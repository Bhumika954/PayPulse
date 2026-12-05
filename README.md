# ⚡ PayPulse

### Daily Payment Reconciliation & Refund Alert System

**Making payment reconciliation faster, smarter, and more transparent.**

PayPulse is a payment reconciliation system designed to simplify the process of matching payment gateway transactions with bank settlement records. It identifies discrepancies, detects settlement timing differences, prevents duplicate uploads, and provides merchant-wise payout summaries.

Built for **PayPulse Commerce**, a business processing approximately 15,000 daily transactions across 250 merchants.

---

## ✨ Key Features

- **Automated Reconciliation** – Matches gateway orders with bank settlements using transaction IDs and payment amounts.
- **Discrepancy Detection** – Identifies missing bank entries, amount mismatches, pending refunds, and other settlement issues.
- **Midnight Cutoff Detection** – Recognises transactions settled across date boundaries within the configured time window.
- **Duplicate Upload Protection** – Uses SHA-256 file hashing to identify previously processed file combinations.
- **Merchant-wise Payout Summary** – Provides visibility into merchant payouts and discrepancies.
- **Persistent Reports & History** – Stores reconciliation results for access across application restarts.
- **Dual Interface** – Offers both a web dashboard and a Java-based console interface.

---

## 🖥️ Application Interfaces

### 1. Web Dashboard

A dashboard for uploading transaction files, viewing reconciliation results, monitoring discrepancies, and analysing merchant payouts.

### 2. Java Console

A menu-driven interface that allows users to:

- Upload gateway and bank CSV files.
- Run transaction reconciliation.
- View the latest reconciliation report.
- Review reconciliation history.
- Detect duplicate file uploads.

Both interfaces use the same Java reconciliation engine while maintaining separate interaction flows.

---

## 🏗️ System Architecture

```text
                 PAYPULSE
                    |
          +---------+---------+
          |                   |
     WEB DASHBOARD       JAVA CONSOLE
          |                   |
      Node.js API         Console Menu
          |                   |
          +---------+---------+
                    |
          RECONCILIATION ENGINE
                 (Java)
                    |
          +---------+---------+
          |                   |
     Gateway Orders      Bank Settlements
          |                   |
          +---------+---------+
                    |
           MATCHING & VALIDATION
                    |
          +---------+---------+
          |         |         |
       Matches  Discrepancies  Payouts
          |         |         |
          +---------+---------+
                    |
             JSON REPORTS
             & HISTORY
```

---

## 🛠️ Technology Stack

| Technology            | Purpose                                          |
| --------------------- | ------------------------------------------------ |
| Java                  | Core reconciliation engine and console interface |
| Node.js               | Backend API and application integration          |
| HTML, CSS, JavaScript | Web dashboard                                    |
| CSV                   | Gateway and bank transaction input               |
| JSON                  | Reconciliation reports and history               |
| SHA-256               | Duplicate upload detection                       |

---

## 📂 Project Structure

```text
PayPulse/
│
├── backend/
│   ├── uploads/
│   ├── package.json
│   └── server.js
│
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── app.js
│
├── java-engine/
│   ├── src/
│   │   ├── ReconciliationEngine.java
│   │   └── PayPulseConsole.java
│   └── out/
│
├── data/
│   ├── gateway_orders.csv
│   ├── bank_settlements.csv
│   ├── reconciliation.json
│   ├── reconciliation-history.json
│   ├── uploads/
│   └── reports/
│
├── TECH_CHOICES.md
├── README.md
└── .gitignore
```

---

## 🚀 Getting Started

### Prerequisites

- Java 17 or later
- Node.js and npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/Bhumika954/PayPulse.git
cd PayPulse
```

### 2. Run the Java Console

Compile the Java source files:

```bash
javac -d java-engine/out java-engine/src/ReconciliationEngine.java java-engine/src/PayPulseConsole.java
```

Launch PayPulse:

```bash
java -cp java-engine/out PayPulseConsole
```

### 3. Console Menu

```text
====================================================
             PAYPULSE PAYMENT RECONCILIATION
====================================================

---------------------- MAIN MENU -------------------
1. Upload CSV files and run reconciliation
2. View latest reconciliation report
3. View reconciliation history
4. Exit
----------------------------------------------------
```

Choose an option and follow the prompts to interact with the system.

### 4. Web Dashboard

The web dashboard and backend are maintained separately from the Java console. Install the backend dependencies and launch the frontend/backend using their respective project configurations.

---

## 📊 Reconciliation Categories

| Category           | Description                                                                 |
| ------------------ | --------------------------------------------------------------------------- |
| Exact Match        | Transaction ID and amount match                                             |
| Missing in Bank    | Gateway transaction has no corresponding bank entry                         |
| Amount Mismatch    | Transaction exists but amounts differ                                       |
| Pending Refund     | Refund is awaiting settlement                                               |
| Midnight Shift     | Settlement appears across a date boundary within the configured time window |
| Missing in Gateway | Bank settlement has no corresponding gateway entry                          |

---

## 📈 Business Impact

PayPulse targets a reconciliation workflow that otherwise requires substantial manual effort.

- Reduces repetitive transaction verification.
- Improves visibility into merchant settlements.
- Helps identify payment discrepancies earlier.
- Prevents repeated processing of identical file uploads.
- Maintains reports and reconciliation history for future reference.

---

## 🧠 Technical Decisions

The project uses CSV files for transaction inputs and JSON for reconciliation reports and history.

The storage approach keeps Version 1.0 lightweight and straightforward. Database-backed storage, indexing, and batch processing are potential improvements for larger transaction volumes.

For detailed design decisions, see [**TECH_CHOICES.md**](TECH_CHOICES.md).

---

## 🔮 Future Enhancements

- Database-backed transaction storage.
- Advanced refund tracking and alerts.
- Automated scheduled reconciliation.
- Merchant-level analytics and visualisations.
- Scalable batch processing for higher transaction volumes.
- Authentication and role-based access control.

---

## 👩‍💻 Author

**Bhumika S.**

Computer Science & Engineering | Software Developer

[GitHub](https://github.com/Bhumika954)

---

\<p align="center">   \<b>PayPulse — Bringing clarity to every transaction.\</b> \</p>
