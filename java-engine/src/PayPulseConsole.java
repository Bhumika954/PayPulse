import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Scanner;

public class PayPulseConsole {

    private static final Path DATA_DIR = Path.of("data");
    private static final Path REPORT_DIR = DATA_DIR.resolve("console-reports");
    private static final Path HISTORY_FILE = DATA_DIR.resolve("console-history.txt");
    private static final DateTimeFormatter FILE_TIME =
            DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss");

    private static final Scanner SCANNER = new Scanner(System.in);

    public static void main(String[] args) {
        try {
            Files.createDirectories(DATA_DIR);
            Files.createDirectories(REPORT_DIR);

            System.out.println();
            System.out.println("====================================================");
            System.out.println("             PAYPULSE PAYMENT RECONCILIATION");
            System.out.println("====================================================");

            boolean running = true;
            while (running) {
                showMenu();
                System.out.print("Enter your choice: ");
                String choice = SCANNER.nextLine().trim();

                switch (choice) {
                    case "1" -> runReconciliation();
                    case "2" -> viewLatestReport();
                    case "3" -> viewHistory();
                    case "4" -> running = false;
                    default -> System.out.println("Invalid choice. Enter 1, 2, 3 or 4.");
                }
            }

            System.out.println("\nThank you for using PayPulse.");
        } catch (Exception e) {
            System.out.println("\nPayPulse could not start: " + e.getMessage());
        }
    }

    private static void showMenu() {
        System.out.println();
        System.out.println("---------------------- MAIN MENU -------------------");
        System.out.println("1. Upload CSV files and run reconciliation");
        System.out.println("2. View latest reconciliation report");
        System.out.println("3. View reconciliation history");
        System.out.println("4. Exit");
        System.out.println("----------------------------------------------------");
    }

    private static void runReconciliation() {
        try {
            System.out.println("\nEnter the CSV file paths.");
            System.out.print("Gateway orders CSV [data/gateway_orders.csv]: ");
            String gatewayInput = SCANNER.nextLine().trim();
            System.out.print("Bank settlements CSV [data/bank_settlements.csv]: ");
            String bankInput = SCANNER.nextLine().trim();

            Path gateway = resolvePath(gatewayInput.isEmpty()
                    ? "data/gateway_orders.csv" : gatewayInput);
            Path bank = resolvePath(bankInput.isEmpty()
                    ? "data/bank_settlements.csv" : bankInput);

            if (!Files.isRegularFile(gateway)) {
                System.out.println("Gateway CSV not found: " + gateway);
                return;
            }
            if (!Files.isRegularFile(bank)) {
                System.out.println("Bank CSV not found: " + bank);
                return;
            }

            String batchHash = sha256(sha256File(gateway) + ":" + sha256File(bank));

            List<String> history = readHistoryLines();
            for (String line : history) {
                String[] fields = line.split("\\t", -1);
                if (fields.length >= 4 && fields[0].equals(batchHash)) {
                    System.out.println("\nDUPLICATE UPLOAD DETECTED");
                    System.out.println("These gateway and bank files have already been processed.");
                    System.out.println("Previous report: " + fields[3]);
                    return;
                }
            }

            String timestamp = LocalDateTime.now().format(FILE_TIME);
            Path report = REPORT_DIR.resolve("reconciliation-" + timestamp + ".json");

            System.out.println("\nProcessing files...");
            ReconciliationEngine.main(new String[] {
                    gateway.toString(),
                    bank.toString(),
                    report.toString()
            });

            if (!Files.isRegularFile(report)) {
                System.out.println("Reconciliation report was not created. History was not updated.");
                return;
            }

            String historyLine = batchHash + "\t"
                    + LocalDateTime.now() + "\t"
                    + gateway.toString() + "\t"
                    + report.toString();

            history.add(historyLine);
            Files.write(HISTORY_FILE, history, StandardCharsets.UTF_8);

            System.out.println("\nReconciliation saved to history.");
        } catch (Exception e) {
            System.out.println("\nReconciliation failed: " + e.getMessage());
        }
    }

    private static void viewLatestReport() {
        try {
            List<String> history = readHistoryLines();
            if (history.isEmpty()) {
                System.out.println("\nNo console reconciliation reports are available yet.");
                return;
            }

            String[] latest = history.get(history.size() - 1).split("\\t", -1);
            if (latest.length < 4) {
                System.out.println("The latest history entry is invalid.");
                return;
            }

            Path report = Path.of(latest[3]);
            if (!Files.isRegularFile(report)) {
                System.out.println("Report file not found: " + report);
                return;
            }

            System.out.println("\nLATEST RECONCILIATION REPORT");
            System.out.println("Processed at: " + latest[1]);
            System.out.println("Report file : " + report);
            System.out.println("----------------------------------------------------");
            System.out.println(Files.readString(report, StandardCharsets.UTF_8));
            System.out.println("----------------------------------------------------");
        } catch (Exception e) {
            System.out.println("Could not read the latest report: " + e.getMessage());
        }
    }

    private static void viewHistory() {
        try {
            List<String> history = readHistoryLines();
            if (history.isEmpty()) {
                System.out.println("\nNo reconciliation history found.");
                return;
            }

            System.out.println("\nRECONCILIATION HISTORY");
            System.out.println("----------------------------------------------------");
            for (int i = history.size() - 1; i >= 0; i--) {
                String[] fields = history.get(i).split("\\t", -1);
                if (fields.length >= 4) {
                    System.out.println((history.size() - i) + ". " + fields[1]);
                    System.out.println("   Gateway: " + fields[2]);
                    System.out.println("   Report : " + fields[3]);
                }
            }
            System.out.println("----------------------------------------------------");
        } catch (Exception e) {
            System.out.println("Could not read history: " + e.getMessage());
        }
    }

    private static List<String> readHistoryLines() throws IOException {
        if (!Files.exists(HISTORY_FILE)) {
            return new ArrayList<>();
        }
        return new ArrayList<>(Files.readAllLines(HISTORY_FILE, StandardCharsets.UTF_8));
    }

    private static Path resolvePath(String value) {
        return Path.of(value).toAbsolutePath().normalize();
    }

    private static String sha256File(Path file) throws Exception {
        byte[] content = Files.readAllBytes(file);
        return sha256(HexFormat.of().formatHex(content));
    }

    private static String sha256(String value) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        return HexFormat.of().formatHex(
                digest.digest(value.getBytes(StandardCharsets.UTF_8)));
    }
}
