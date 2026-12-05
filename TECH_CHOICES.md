# TECH_CHOICES.md

The Thinking Behind PayPulse

1. Why I Chose This Storage Approach

I wanted PayPulse to be simple, lightweight, and reliable without introducing unnecessary complexity.

I chose CSV for gateway and bank transaction feeds because these are the files the reconciliation process works with every day. CSV makes transaction records easy to read, validate, and compare.

For storing reconciliation results, I chose JSON. It allows me to preserve merchant payouts, matched transactions, discrepancies, and processing history in a structured format. The data also remains available when the application restarts.

For Version 1.0, CSV and JSON felt like the right fit for the project's requirements.

2. An Alternative I Considered

I considered SQLite for persistent storage. It would provide structured queries and database level transaction management.

However, the current version primarily processes daily CSV files and stores reconciliation reports. CSV and JSON were sufficient for this scope, so I decided to avoid adding another dependency.

I prefer keeping the architecture lean rather than introducing tools the project doesn't need yet.

3. What Happens If Daily Data Grows 10×

PayPulse is designed around daily transaction feeds, but the client's scale is approximately 15,000 transactions per day. A 10× increase would mean handling 150,000 transactions daily.

At that scale, repeatedly reading and rewriting large CSV and JSON files could become inefficient. Duplicate checks and historical report retrieval could also take longer.

To handle this growth, I would migrate persistent transaction storage to PostgreSQL, add indexes on frequently searched fields such as transaction IDs and merchant IDs, and introduce batch processing.

The goal is to build something that works well today without making future growth harder. Version 1.0 stays lightweight, but the architecture has a clear path forward.

Core technologies: Java, Node.js, JavaScript
Storage formats: CSV and JSON