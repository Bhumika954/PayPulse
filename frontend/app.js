
const API_BASE = "http://localhost:3000/api";

const gatewayInput = document.getElementById("gateway-file");
const bankInput = document.getElementById("bank-file");
const gatewayName = document.getElementById("gateway-file-name");
const bankName = document.getElementById("bank-file-name");
const reconcileButton = document.getElementById("reconcile-button");
const uploadMessage = document.getElementById("upload-message");

let gatewayFile = null;
let bankFile = null;
let isProcessing = false;

// ==================================================
// INITIALIZATION
// ==================================================

document.addEventListener("DOMContentLoaded", initialiseApp);

async function initialiseApp() {
    updateDate();
    setupFileInputs();
    setupNavigation();
    setupReconciliationButton();

    const backendOnline = await checkBackend();

    if (backendOnline) {
        // Load saved report automatically when dashboard opens
        await loadLatestReport();

        // Load reconciliation history
        await loadHistory();
    }
}

function updateDate() {
    const dateElement = document.getElementById("current-date");

    if (dateElement) {
        dateElement.textContent = new Date().toLocaleDateString("en-IN", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        });
    }
}

// ==================================================
// FILE INPUTS
// ==================================================

function setupFileInputs() {
    if (!gatewayInput || !bankInput) {
        console.error("CSV input elements were not found.");
        return;
    }

    gatewayInput.addEventListener("change", () => {
        gatewayFile = gatewayInput.files[0] || null;

        if (gatewayName) {
            gatewayName.textContent = gatewayFile
                ? gatewayFile.name
                : "No file selected";
        }

        clearMessage();
        updateButtonState();
    });

    bankInput.addEventListener("change", () => {
        bankFile = bankInput.files[0] || null;

        if (bankName) {
            bankName.textContent = bankFile
                ? bankFile.name
                : "No file selected";
        }

        clearMessage();
        updateButtonState();
    });

    updateButtonState();
}

function updateButtonState() {
    if (!reconcileButton) return;

    reconcileButton.disabled =
        !gatewayFile || !bankFile || isProcessing;

    reconcileButton.style.opacity = reconcileButton.disabled
        ? "0.55"
        : "1";

    reconcileButton.style.cursor = reconcileButton.disabled
        ? "not-allowed"
        : "pointer";
}

function setupReconciliationButton() {
    if (!reconcileButton) return;

    reconcileButton.addEventListener("click", runReconciliation);
}

// ==================================================
// BACKEND CONNECTION
// ==================================================

async function checkBackend() {
    try {
        const response = await fetch(`${API_BASE}/health`);

        if (!response.ok) {
            throw new Error("Backend health check failed.");
        }

        const result = await response.json();

        console.log("PayPulse backend:", result.status);
        setSystemStatus(true);

        return true;

    } catch (error) {
        console.error("Backend connection error:", error);

        setSystemStatus(false);

        showMessage(
            "Cannot connect to the backend. Start the Node.js server first.",
            "error"
        );

        return false;
    }
}

function setSystemStatus(isOnline) {
    const statusElements = document.querySelectorAll(
        ".system-status, .system-indicator"
    );

    statusElements.forEach(element => {
        element.textContent = isOnline
            ? "System Online"
            : "Backend Offline";
    });
}

// ==================================================
// LOAD LATEST SAVED REPORT
// ==================================================

async function loadLatestReport() {
    try {
        const response = await fetch(
            `${API_BASE}/reports/latest`,
            { cache: "no-store" }
        );

        if (response.status === 404) {
            console.log("No previous reconciliation report found.");
            return false;
        }

        if (!response.ok) {
            throw new Error("Unable to load the latest report.");
        }

        const result = await response.json();

        if (!result.success || !result.report) {
            throw new Error("Saved report data is unavailable.");
        }

        displayReport(result.report);

        console.log("Latest saved reconciliation report loaded.");

        return true;

    } catch (error) {
        console.error("Latest report loading error:", error);
        return false;
    }
}

// ==================================================
// RECONCILIATION
// ==================================================

async function runReconciliation() {
    if (!gatewayFile || !bankFile || isProcessing) {
        showMessage("Please select both CSV files.", "error");
        return;
    }

    if (
        !gatewayFile.name.toLowerCase().endsWith(".csv") ||
        !bankFile.name.toLowerCase().endsWith(".csv")
    ) {
        showMessage("Please select valid CSV files.", "error");
        return;
    }

    isProcessing = true;
    updateButtonState();

    reconcileButton.textContent = "Processing...";

    showMessage(
        "Uploading files and reconciling transactions...",
        "info"
    );

    try {
        const [gatewayCsv, bankCsv] = await Promise.all([
            readFile(gatewayFile),
            readFile(bankFile)
        ]);

        const response = await fetch(`${API_BASE}/reconcile`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                gatewayCsv,
                bankCsv
            })
        });

        const result = await response.json();

        // Handle previously processed files
        if (response.status === 409 || result.duplicate === true) {
            // Load the latest saved report into the dashboard
            const reportLoaded = await loadLatestReport();

            await loadHistory();

            if (reportLoaded) {
                showMessage(
                    "These files have already been processed. Your previously saved reconciliation report is displayed below.",
                    "warning"
                );
            } else {
                showMessage(
                    "Duplicate upload detected, but the saved report could not be loaded.",
                    "error"
                );
            }

            return;
        }

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Reconciliation failed."
            );
        }

        // Display newly generated report
        displayReport(result.report);

        // Refresh history
        await loadHistory();

        showMessage(
            "Reconciliation completed successfully!",
            "success"
        );

    } catch (error) {
        console.error("Reconciliation error:", error);

        showMessage(
            error.message || "Something went wrong during reconciliation.",
            "error"
        );

    } finally {
        isProcessing = false;

        reconcileButton.textContent = "Run Reconciliation →";

        updateButtonState();
    }
}

// ==================================================
// READ CSV FILE
// ==================================================

function readFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => resolve(reader.result);

        reader.onerror = () => {
            reject(new Error(`Could not read ${file.name}.`));
        };

        reader.readAsText(file);
    });
}

// ==================================================
// DISPLAY REPORT
// ==================================================

function displayReport(report) {
    if (!report) return;

    const summary = report.summary || {};

    const totalTransactions =
        Number(summary.gatewayTransactions || 0) +
        Number(summary.bankTransactions || 0);

    setText("total-transactions", totalTransactions);

    setText(
        "matched-transactions",
        summary.matchedTransactions ?? 0
    );

    setText(
        "discrepancy-count",
        summary.discrepancyCount ?? 0
    );

    setText(
        "total-payout",
        formatCurrency(summary.totalMerchantPayout || 0)
    );

    renderMerchantSummary(report.merchantSummaries || []);

    renderDiscrepancies(report.discrepancies || []);
}

// ==================================================
// MERCHANT SUMMARY
// ==================================================

function renderMerchantSummary(merchants) {
    const tableBody = document.getElementById("merchant-table-body");

    if (!tableBody) return;

    if (!merchants.length) {
        tableBody.innerHTML = emptyRow(
            4,
            "No merchant data available."
        );

        return;
    }

    tableBody.innerHTML = merchants.map(merchant => `
        <tr>
            <td>${escapeHtml(merchant.merchantId)}</td>
            <td>${Number(merchant.matchedTransactions || 0)}</td>
            <td>${Number(merchant.discrepancies || 0)}</td>
            <td>${formatCurrency(merchant.payout || 0)}</td>
        </tr>
    `).join("");
}

// ==================================================
// DISCREPANCY REPORT
// ==================================================

function renderDiscrepancies(discrepancies) {
    const tableBody = document.getElementById("discrepancy-table-body");

    if (!tableBody) return;

    if (!discrepancies.length) {
        tableBody.innerHTML = emptyRow(
            5,
            "No discrepancies to display."
        );

        return;
    }

    tableBody.innerHTML = discrepancies.map(item => `
        <tr>
            <td>${escapeHtml(item.transactionId)}</td>
            <td>${escapeHtml(item.merchantId)}</td>
            <td>${formatCurrency(item.amount || 0)}</td>
            <td>${escapeHtml(formatCategory(item.category))}</td>
            <td>${escapeHtml(item.details || "")}</td>
        </tr>
    `).join("");
}

// ==================================================
// RECONCILIATION HISTORY
// ==================================================

async function loadHistory() {
    const tableBody = document.getElementById("history-table-body");

    try {
        const response = await fetch(
            `${API_BASE}/history`,
            { cache: "no-store" }
        );

        if (!response.ok) {
            throw new Error("Could not load reconciliation history.");
        }

        const result = await response.json();

        if (!result.success) {
            throw new Error("History loading failed.");
        }

        const history = result.history || [];

        if (!tableBody) return;

        if (!history.length) {
            tableBody.innerHTML = emptyRow(
                5,
                "No reconciliation history yet."
            );

            return;
        }

        tableBody.innerHTML = history
            .slice()
            .sort(
                (a, b) =>
                    new Date(b.processedAt) -
                    new Date(a.processedAt)
            )
            .map(item => {
                const summary = item.summary || {};

                return `
                    <tr>
                        <td>${formatDate(item.processedAt)}</td>
                        <td>${Number(summary.gatewayTransactions || 0)}</td>
                        <td>${Number(summary.bankTransactions || 0)}</td>
                        <td>${Number(summary.discrepancyCount || 0)}</td>
                        <td>${formatCurrency(summary.totalMerchantPayout || 0)}</td>
                    </tr>
                `;
            }).join("");

    } catch (error) {
        console.error("History loading error:", error);

        if (tableBody) {
            tableBody.innerHTML = emptyRow(
                5,
                "Unable to load history. Check backend connection."
            );
        }
    }
}

// ==================================================
// NAVIGATION
// ==================================================

function setupNavigation() {
    document.querySelectorAll("[data-target]").forEach(link => {
        link.addEventListener("click", event => {
            event.preventDefault();

            const target = document.getElementById(
                link.dataset.target
            );

            if (target) {
                target.scrollIntoView({
                    behavior: "smooth",
                    block: "start"
                });
            }

            document.querySelectorAll("[data-target]").forEach(item => {
                item.classList.remove("active");
            });

            link.classList.add("active");
        });
    });
}

// ==================================================
// MESSAGE DISPLAY
// ==================================================

function showMessage(message, type = "info") {
    if (!uploadMessage) {
        console.log(message);
        return;
    }

    uploadMessage.textContent = message;
    uploadMessage.className = `upload-message ${type}`;
    uploadMessage.style.display = "block";
}

function clearMessage() {
    if (!uploadMessage) return;

    uploadMessage.textContent = "";
    uploadMessage.style.display = "none";
    uploadMessage.className = "upload-message";
}

// ==================================================
// HELPERS
// ==================================================

function setText(id, value) {
    const element = document.getElementById(id);

    if (element) {
        element.textContent = value;
    }
}

function formatCurrency(value) {
    return Number(value || 0).toLocaleString("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function formatCategory(category) {
    return String(category || "")
        .toLowerCase()
        .split("_")
        .map(word =>
            word.charAt(0).toUpperCase() + word.slice(1)
        )
        .join(" ");
}

function emptyRow(columns, message) {
    return `
        <tr>
            <td colspan="${columns}" style="text-align:center;padding:24px;">
                ${escapeHtml(message)}
            </td>
        </tr>
    `;
}

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}
