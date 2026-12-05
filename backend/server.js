
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");

const PORT = 3000;

const ROOT = path.resolve(__dirname, "..");
const DATA = path.join(ROOT, "data");
const UPLOADS = path.join(DATA, "uploads");
const REPORTS = path.join(DATA, "reports");

const JAVA_OUTPUT = path.join(ROOT, "java-engine", "out");
const CLASS_FILE = path.join(JAVA_OUTPUT, "ReconciliationEngine.class");
const HISTORY_FILE = path.join(DATA, "reconciliation-history.json");

const MAX_REQUEST_SIZE = 10 * 1024 * 1024;

// ==================================================
// DIRECTORY SETUP
// ==================================================

function ensureDirectories() {
    [DATA, UPLOADS, REPORTS, JAVA_OUTPUT].forEach(directory => {
        fs.mkdirSync(directory, { recursive: true });
    });

    if (!fs.existsSync(HISTORY_FILE)) {
        fs.writeFileSync(HISTORY_FILE, "[]", "utf8");
    }
}

// ==================================================
// HISTORY MANAGEMENT
// ==================================================

function readHistory() {
    try {
        const history = JSON.parse(
            fs.readFileSync(HISTORY_FILE, "utf8")
        );

        if (!Array.isArray(history)) {
            throw new Error("History must be an array.");
        }

        return history;
    } catch (error) {
        throw new Error("Reconciliation history file is invalid.");
    }
}

function writeHistory(history) {
    fs.writeFileSync(
        HISTORY_FILE,
        JSON.stringify(history, null, 2),
        "utf8"
    );
}

// ==================================================
// HASHING
// ==================================================

function hashContent(content) {
    return crypto
        .createHash("sha256")
        .update(content, "utf8")
        .digest("hex");
}

// ==================================================
// RESPONSE HELPER
// ==================================================

function sendResponse(res, status, data) {
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store"
    });

    res.end(JSON.stringify(data));
}

// ==================================================
// REQUEST BODY READER
// ==================================================

function readRequestBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        let rejected = false;

        req.on("data", chunk => {
            if (rejected) return;

            size += chunk.length;

            if (size > MAX_REQUEST_SIZE) {
                rejected = true;
                reject(new Error("Request exceeds 10 MB limit."));
                req.resume();
                return;
            }

            chunks.push(chunk);
        });

        req.on("end", () => {
            if (rejected) return;

            try {
                const rawBody = Buffer.concat(chunks).toString("utf8");
                const parsedBody = JSON.parse(rawBody);

                if (
                    !parsedBody ||
                    typeof parsedBody !== "object" ||
                    Array.isArray(parsedBody)
                ) {
                    throw new Error("Request body must be a JSON object.");
                }

                resolve(parsedBody);
            } catch (error) {
                reject(
                    new Error(
                        error.message === "Request body must be a JSON object."
                            ? error.message
                            : "Invalid JSON request."
                    )
                );
            }
        });

        req.on("error", error => {
            if (!rejected) reject(error);
        });
    });
}

// ==================================================
// CSV NORMALIZATION
// ==================================================

function normalizeCsv(value) {
    let current = value;

    for (let i = 0; i < 5; i++) {
        if (typeof current === "string") {
            return current;
        }

        if (Buffer.isBuffer(current)) {
            return current.toString("utf8");
        }

        if (
            current &&
            typeof current === "object" &&
            !Array.isArray(current) &&
            Object.prototype.hasOwnProperty.call(current, "value")
        ) {
            current = current.value;
            continue;
        }

        return null;
    }

    return typeof current === "string" ? current : null;
}

// ==================================================
// CSV VALIDATION
// ==================================================

function validateCsv(content, type) {
    if (typeof content !== "string" || !content.trim()) {
        throw new Error(`${type} CSV is empty or could not be read.`);
    }

    const lines = content
        .replace(/^\uFEFF/, "")
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(line => line.length > 0);

    if (lines.length === 0) {
        throw new Error(`${type} CSV does not contain a header row.`);
    }

    const headers = lines[0]
        .replace(/^\uFEFF/, "")
        .split(",")
        .map(header =>
            header.trim().replace(/^"|"$/g, "").toLowerCase()
        );

    const required = [
        "transaction_id",
        "merchant_id",
        "amount",
        "status",
        type === "gateway" ? "transaction_time" : "settlement_time"
    ];

    const missing = required.filter(
        field => !headers.includes(field)
    );

    if (missing.length > 0) {
        throw new Error(
            `${type} CSV is missing required column(s): ${missing.join(", ")}. ` +
            `Detected headers: ${headers.join(", ")}`
        );
    }

    if (lines.length < 2) {
        throw new Error(`${type} CSV contains headers but no transaction rows.`);
    }
}

// ==================================================
// JAVA ENGINE
// ==================================================

function runJavaEngine(gatewayFile, bankFile, reportFile) {
    return new Promise((resolve, reject) => {
        if (!fs.existsSync(CLASS_FILE)) {
            reject(
                new Error(
                    "Java engine is not compiled. Compile ReconciliationEngine.java first."
                )
            );
            return;
        }

        execFile(
            "java",
            [
                "-cp",
                JAVA_OUTPUT,
                "ReconciliationEngine",
                gatewayFile,
                bankFile,
                reportFile
            ],
            {
                cwd: ROOT,
                timeout: 30000
            },
            (error, stdout, stderr) => {
                if (error) {
                    reject(
                        new Error(
                            stderr || error.message ||
                            "Java engine execution failed."
                        )
                    );
                    return;
                }

                resolve(stdout);
            }
        );
    });
}

// ==================================================
// REPORT VALIDITY
// ==================================================

function hasTransactionData(report) {
    const summary = report?.summary || {};

    return (
        Number(summary.gatewayTransactions || 0) > 0 ||
        Number(summary.bankTransactions || 0) > 0
    );
}

// ==================================================
// LATEST REPORT
// ==================================================

function getLatestReport() {
    const history = readHistory();

    if (history.length === 0) {
        return null;
    }

    const sortedHistory = [...history].sort(
        (a, b) =>
            new Date(b.processedAt).getTime() -
            new Date(a.processedAt).getTime()
    );

    let latestValidReport = null;
    let latestAvailableReport = null;

    for (const entry of sortedHistory) {
        if (
            !entry.report ||
            path.basename(entry.report) !== entry.report ||
            !entry.report.endsWith(".json")
        ) {
            continue;
        }

        const reportFile = path.join(REPORTS, entry.report);

        if (!fs.existsSync(reportFile)) {
            continue;
        }

        try {
            const report = JSON.parse(
                fs.readFileSync(reportFile, "utf8")
            );

            const reportData = {
                report,
                processedAt: entry.processedAt,
                reportName: entry.report
            };

            // Remember the newest available report as a fallback.
            if (!latestAvailableReport) {
                latestAvailableReport = reportData;
            }

            // Prefer the newest report containing actual transactions.
            if (hasTransactionData(report)) {
                latestValidReport = reportData;
                break;
            }
        } catch (error) {
            console.error(
                `Could not read report ${entry.report}:`,
                error.message
            );
        }
    }

    return latestValidReport || latestAvailableReport;
}

// ==================================================
// RECONCILIATION
// ==================================================

async function reconcile(req, res) {
    try {
        const body = await readRequestBody(req);

        const gatewayCsv = normalizeCsv(body.gatewayCsv);
        const bankCsv = normalizeCsv(body.bankCsv);

        console.log("GATEWAY CSV TYPE:", typeof gatewayCsv);
        console.log("GATEWAY CSV LENGTH:", gatewayCsv?.length);
        console.log("BANK CSV TYPE:", typeof bankCsv);
        console.log("BANK CSV LENGTH:", bankCsv?.length);

        validateCsv(gatewayCsv, "gateway");
        validateCsv(bankCsv, "bank");

        const gatewayHash = hashContent(gatewayCsv);
        const bankHash = hashContent(bankCsv);

        const batchHash = hashContent(
            gatewayHash + ":" + bankHash
        );

        const history = readHistory();

        const previous = history.find(
            item => item.batchHash === batchHash
        );

        if (previous) {
            return sendResponse(res, 409, {
                success: false,
                message: "Duplicate upload detected. This feed pair has already been processed.",
                previousReport: previous.report
            });
        }

        const gatewayFile = path.join(
            UPLOADS,
            `gateway-${gatewayHash}.csv`
        );

        const bankFile = path.join(
            UPLOADS,
            `bank-${bankHash}.csv`
        );

        fs.writeFileSync(gatewayFile, gatewayCsv, "utf8");
        fs.writeFileSync(bankFile, bankCsv, "utf8");

        const reportName = `reconciliation-${Date.now()}.json`;
        const reportFile = path.join(REPORTS, reportName);

        const javaOutput = await runJavaEngine(
            gatewayFile,
            bankFile,
            reportFile
        );

        if (!fs.existsSync(reportFile)) {
            throw new Error("Java engine did not generate a report.");
        }

        const report = JSON.parse(
            fs.readFileSync(reportFile, "utf8")
        );

        // Do not save an empty report as a successful reconciliation.
        if (!hasTransactionData(report)) {
            fs.unlinkSync(reportFile);

            throw new Error(
                "The Java engine generated an empty report. " +
                "No new reconciliation result was saved."
            );
        }

        const historyEntry = {
            batchHash,
            gatewayHash,
            bankHash,
            processedAt: new Date().toISOString(),
            report: reportName,
            summary: report.summary
        };

        history.push(historyEntry);
        writeHistory(history);

        return sendResponse(res, 200, {
            success: true,
            message: "Reconciliation completed successfully.",
            report,
            javaOutput
        });

    } catch (error) {
        console.error("Reconciliation error:", error);

        const isClientError =
            error.message.includes("CSV") ||
            error.message.includes("JSON") ||
            error.message.includes("10 MB") ||
            error.message.includes("Request body");

        return sendResponse(res, isClientError ? 400 : 500, {
            success: false,
            message: error.message
        });
    }
}

// ==================================================
// SERVER
// ==================================================

ensureDirectories();

const server = http.createServer((req, res) => {
    let pathname;

    try {
        pathname = new URL(
            req.url,
            `http://${req.headers.host || "localhost"}`
        ).pathname;
    } catch {
        return sendResponse(res, 400, {
            success: false,
            message: "Invalid request URL."
        });
    }

    if (req.method === "OPTIONS") {
        res.writeHead(204, {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type"
        });

        return res.end();
    }

    // Health check
    if (req.method === "GET" && pathname === "/api/health") {
        return sendResponse(res, 200, {
            success: true,
            application: "PayPulse",
            status: "running"
        });
    }

    // History
    if (req.method === "GET" && pathname === "/api/history") {
        try {
            return sendResponse(res, 200, {
                success: true,
                history: readHistory()
            });
        } catch (error) {
            return sendResponse(res, 500, {
                success: false,
                message: error.message
            });
        }
    }

    // Latest valid report
    if (
        req.method === "GET" &&
        pathname === "/api/reports/latest"
    ) {
        try {
            const latest = getLatestReport();

            if (!latest) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "No reconciliation report is available yet."
                });
            }

            return sendResponse(res, 200, {
                success: true,
                ...latest
            });
        } catch (error) {
            console.error("Latest report error:", error);

            return sendResponse(res, 500, {
                success: false,
                message: error.message
            });
        }
    }

    // Reconciliation
    if (req.method === "POST" && pathname === "/api/reconcile") {
        return reconcile(req, res);
    }

    return sendResponse(res, 404, {
        success: false,
        message: "API endpoint not found."
    });
});

// ==================================================
// START SERVER
// ==================================================

server.listen(PORT, () => {
    console.log("------------------------------------");
    console.log("       PAYPULSE BACKEND");
    console.log("------------------------------------");
    console.log(`Server running at http://localhost:${PORT}`);
    console.log("Health: GET /api/health");
    console.log("History: GET /api/history");
    console.log("Latest report: GET /api/reports/latest");
    console.log("Reconcile: POST /api/reconcile");
    console.log("------------------------------------");
});
