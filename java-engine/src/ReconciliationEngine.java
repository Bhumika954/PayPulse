
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class ReconciliationEngine {

    static class Transaction {
        String id;
        String merchantId;
        BigDecimal amount;
        LocalDateTime time;
        String status;

        Transaction(String id, String merchantId, BigDecimal amount,
                    LocalDateTime time, String status) {
            this.id = id;
            this.merchantId = merchantId;
            this.amount = amount;
            this.time = time;
            this.status = status;
        }
    }

    static class Result {
        String id, merchantId, category, details;
        BigDecimal amount;

        Result(String id, String merchantId, BigDecimal amount,
               String category, String details) {
            this.id = id;
            this.merchantId = merchantId;
            this.amount = amount;
            this.category = category;
            this.details = details;
        }
    }

    static class MerchantSummary {
        int matched = 0;
        int discrepancies = 0;
        BigDecimal payout = BigDecimal.ZERO;
    }

    static List<String> parseCsvLine(String line) {
        List<String> values = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        boolean quoted = false;

        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);

            if (c == '"') {
                if (quoted && i + 1 < line.length()
                        && line.charAt(i + 1) == '"') {
                    current.append('"');
                    i++;
                } else {
                    quoted = !quoted;
                }
            } else if (c == ',' && !quoted) {
                values.add(current.toString().trim());
                current.setLength(0);
            } else {
                current.append(c);
            }
        }

        values.add(current.toString().trim());
        return values;
    }

    static List<Transaction> readTransactions(
            String filename, boolean gateway) throws IOException {

        List<String> lines = Files.readAllLines(Path.of(filename));

        if (lines.isEmpty()) {
            throw new IllegalArgumentException("Empty CSV: " + filename);
        }

        List<String> headers = parseCsvLine(lines.get(0));
        List<Transaction> transactions = new ArrayList<>();

        for (int i = 1; i < lines.size(); i++) {
            if (lines.get(i).isBlank()) continue;

            try {
                List<String> row = parseCsvLine(lines.get(i));

                if (row.size() != headers.size()) {
                    throw new IllegalArgumentException("Invalid column count");
                }

                Map<String, String> values = new LinkedHashMap<>();

                for (int j = 0; j < headers.size(); j++) {
                    values.put(headers.get(j).toLowerCase(), row.get(j));
                }

                String id = values.get("transaction_id");
                String merchant = values.get("merchant_id");
                String amountText = values.get("amount");
                String timeText = values.get(
                        gateway ? "transaction_time" : "settlement_time");
                String status = values.get("status");

                if (id == null || id.isBlank()
                        || merchant == null || merchant.isBlank()
                        || amountText == null || amountText.isBlank()
                        || timeText == null || timeText.isBlank()
                        || status == null || status.isBlank()) {
                    throw new IllegalArgumentException("Missing required field");
                }

                BigDecimal amount = new BigDecimal(amountText);

                if (amount.signum() < 0) {
                    throw new IllegalArgumentException("Negative amount");
                }

                LocalDateTime time = LocalDateTime.parse(timeText);

                transactions.add(new Transaction(
                        id, merchant, amount, time, status.toUpperCase()));

            } catch (Exception e) {
                System.out.println("Skipped invalid row " + (i + 1)
                        + " in " + filename + ": " + e.getMessage());
            }
        }

        return transactions;
    }

    static Map<String, List<Transaction>> groupById(
            List<Transaction> transactions) {

        Map<String, List<Transaction>> grouped = new LinkedHashMap<>();

        for (Transaction transaction : transactions) {
            grouped.computeIfAbsent(
                    transaction.id, key -> new ArrayList<>()
            ).add(transaction);
        }

        return grouped;
    }

    static void addDiscrepancy(
            List<Result> results,
            Map<String, MerchantSummary> summaries,
            Transaction transaction,
            String category,
            String details) {

        results.add(new Result(
                transaction.id,
                transaction.merchantId,
                transaction.amount,
                category,
                details
        ));

        MerchantSummary summary = summaries.computeIfAbsent(
                transaction.merchantId, key -> new MerchantSummary());

        summary.discrepancies++;
    }

    static boolean isMidnightShift(
            LocalDateTime gatewayTime,
            LocalDateTime bankTime) {

        if (gatewayTime.toLocalDate().equals(bankTime.toLocalDate())) {
            return false;
        }

        long minutes = Math.abs(
                Duration.between(gatewayTime, bankTime).toMinutes());

        return minutes <= 10;
    }

    static String json(String value) {
        if (value == null) return "null";

        return "\"" + value.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r") + "\"";
    }

    static String money(BigDecimal amount) {
        return amount.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString();
    }

    static void writeReport(
            String outputFile,
            List<Result> discrepancies,
            Map<String, MerchantSummary> summaries,
            int gatewayCount,
            int bankCount,
            int matched,
            int midnightShifts) throws IOException {

        BigDecimal totalPayout = BigDecimal.ZERO;

        StringBuilder output = new StringBuilder();

        output.append("{\n");
        output.append("\"generatedAt\":").append(json(LocalDateTime.now().toString())).append(",\n");

        output.append("\"summary\":{");
        output.append("\"gatewayTransactions\":").append(gatewayCount).append(",");
        output.append("\"bankTransactions\":").append(bankCount).append(",");
        output.append("\"matchedTransactions\":").append(matched).append(",");
        output.append("\"midnightCutoffShifts\":").append(midnightShifts).append(",");
        output.append("\"discrepancyCount\":").append(discrepancies.size()).append(",");
        output.append("\"totalMerchantPayout\":");

        for (MerchantSummary summary : summaries.values()) {
            totalPayout = totalPayout.add(summary.payout);
        }

        output.append(money(totalPayout)).append("},\n");

        output.append("\"merchantSummaries\":[");

        boolean first = true;

        for (Map.Entry<String, MerchantSummary> entry : summaries.entrySet()) {
            if (!first) output.append(",");
            first = false;

            MerchantSummary s = entry.getValue();

            output.append("{\"merchantId\":").append(json(entry.getKey()));
            output.append(",\"matchedTransactions\":").append(s.matched);
            output.append(",\"discrepancies\":").append(s.discrepancies);
            output.append(",\"payout\":").append(money(s.payout)).append("}");
        }

        output.append("],\n\"discrepancies\":[");

        first = true;

        for (Result r : discrepancies) {
            if (!first) output.append(",");
            first = false;

            output.append("{\"transactionId\":").append(json(r.id));
            output.append(",\"merchantId\":").append(json(r.merchantId));
            output.append(",\"amount\":").append(money(r.amount));
            output.append(",\"category\":").append(json(r.category));
            output.append(",\"details\":").append(json(r.details)).append("}");
        }

        output.append("]\n}");

        Files.writeString(Path.of(outputFile), output.toString());
    }

    public static void main(String[] args) throws Exception {

        String gatewayFile = args.length > 0
                ? args[0] : "data/gateway_orders.csv";

        String bankFile = args.length > 1
                ? args[1] : "data/bank_settlements.csv";

        String outputFile = args.length > 2
                ? args[2] : "data/reconciliation.json";

        List<Transaction> gateway = readTransactions(gatewayFile, true);
        List<Transaction> bank = readTransactions(bankFile, false);

        Map<String, List<Transaction>> gatewayMap = groupById(gateway);
        Map<String, List<Transaction>> bankMap = groupById(bank);

        List<Result> discrepancies = new ArrayList<>();
        Map<String, MerchantSummary> summaries = new LinkedHashMap<>();

        int matched = 0;
        int midnightShifts = 0;

        for (Map.Entry<String, List<Transaction>> entry : gatewayMap.entrySet()) {

            String id = entry.getKey();
            List<Transaction> gatewayRecords = entry.getValue();
            List<Transaction> bankRecords = bankMap.get(id);

            if (gatewayRecords.size() > 1) {
                for (Transaction g : gatewayRecords) {
                    addDiscrepancy(discrepancies, summaries, g,
                            "DUPLICATE_GATEWAY_TRANSACTION",
                            "Transaction ID appears multiple times in gateway file");
                }
                continue;
            }

            Transaction g = gatewayRecords.get(0);

            if ("PENDING_REFUND".equals(g.status)) {
                addDiscrepancy(discrepancies, summaries, g,
                        "PENDING_REFUND",
                        "Refund has been initiated but is not confirmed as settled");
                continue;
            }

            if (bankRecords == null || bankRecords.isEmpty()) {
                addDiscrepancy(discrepancies, summaries, g,
                        "MISSING_IN_BANK",
                        "Gateway transaction has no corresponding bank record");
                continue;
            }

            if (bankRecords.size() > 1) {
                addDiscrepancy(discrepancies, summaries, g,
                        "DUPLICATE_BANK_TRANSACTION",
                        "Multiple bank records found for this transaction ID");
                continue;
            }

            Transaction b = bankRecords.get(0);

            if (!"SETTLED".equals(b.status)) {
                addDiscrepancy(discrepancies, summaries, g,
                        "BANK_NOT_SETTLED",
                        "Bank record exists but is not marked as settled");
                continue;
            }

            if (g.amount.compareTo(b.amount) != 0) {
                addDiscrepancy(discrepancies, summaries, g,
                        "AMOUNT_MISMATCH",
                        "Gateway amount " + money(g.amount)
                                + " differs from bank amount " + money(b.amount));
                continue;
            }

            MerchantSummary summary = summaries.computeIfAbsent(
                    g.merchantId, key -> new MerchantSummary());

            summary.payout = summary.payout.add(b.amount);

            if (isMidnightShift(g.time, b.time)) {
                addDiscrepancy(discrepancies, summaries, g,
                        "MIDNIGHT_CUTOFF_SHIFT",
                        "Matching transaction crossed the midnight date boundary");

                midnightShifts++;
            } else {
                summary.matched++;
                matched++;
            }
        }

        for (Map.Entry<String, List<Transaction>> entry : bankMap.entrySet()) {

            if (gatewayMap.containsKey(entry.getKey())) continue;

            for (Transaction b : entry.getValue()) {
                addDiscrepancy(discrepancies, summaries, b,
                        "MISSING_IN_GATEWAY",
                        "Bank settlement has no corresponding gateway transaction");
            }
        }

        writeReport(outputFile, discrepancies, summaries,
                gateway.size(), bank.size(), matched, midnightShifts);

        System.out.println("\n========== PAYPULSE RECONCILIATION ==========");
        System.out.println("Gateway transactions : " + gateway.size());
        System.out.println("Bank transactions    : " + bank.size());
        System.out.println("Exact matches        : " + matched);
        System.out.println("Midnight shifts      : " + midnightShifts);
        System.out.println("Discrepancies        : " + discrepancies.size());

        BigDecimal total = BigDecimal.ZERO;

        for (MerchantSummary summary : summaries.values()) {
            total = total.add(summary.payout);
        }

        System.out.println("Total merchant payout: Rs. " + money(total));
        System.out.println("Report saved to      : " + outputFile);
        System.out.println("=============================================");
    }
}
