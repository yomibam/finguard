# FinGuard

**A fraud detection and investigation platform for monitoring financial
transactions, assessing risk, and maintaining verifiable audit
records.**

FinGuard is a full-stack portfolio application that connects transaction
monitoring, rule-based checks, machine-learning risk assessment, analyst
investigations, and cryptographically verifiable audit records.

> **Project status:** The local transaction, risk assessment,
> investigation, ML integration, and blockchain audit-verification
> workflows have been implemented. Authentication/RBAC, broader
> automated testing, production hardening, CI/CD, and cloud deployment
> are being developed or planned.

## Contents

-   [Overview](#overview)
-   [How FinGuard works](#how-finguard-works)
-   [Architecture](#architecture)
-   [Technology stack](#technology-stack)
-   [Project structure](#project-structure)
-   [Run locally](#run-locally)
-   [Configuration](#configuration)
-   [API overview](#api-overview)
-   [Blockchain audit verification](#blockchain-audit-verification)
-   [Security and limitations](#security-and-limitations)
-   [Project status](#project-status)
-   [Future improvements](#future-improvements)

## Overview

Financial businesses process large volumes of payments. Manually
checking every transaction is impractical, while relying entirely on
automated decisions can create risk. FinGuard demonstrates an end-to-end
workflow that helps identify transactions that may need attention and
gives analysts tools to investigate them.

FinGuard is designed to:

-   Receive and store financial transaction data.
-   Evaluate transactions using configurable rule-based checks.
-   Request a machine-learning risk prediction.
-   Combine available risk signals into an assessment.
-   Raise alerts for transactions that meet configured criteria.
-   Support analysts as they investigate alerts and record findings.
-   Maintain audit events and verify whether anchored audit evidence has
    changed.

FinGuard is a decision-support and investigation platform. A risk score
is not proof of fraud, and human review remains important.

## How FinGuard works

``` mermaid
flowchart TD
    A[Transaction submitted] --> B[Validate input and check duplicates]
    B --> C[Store transaction]
    C --> D[Run rule-based checks]
    C --> E[Request ML prediction]
    D --> F[Combine available risk signals]
    E --> F
    F --> G[Save risk assessment]
    G --> H{Meets alert criteria?}
    H -->|No| I[Retain transaction and assessment]
    H -->|Yes| J[Create fraud alert]
    J --> K[Analyst reviews alert]
    K --> L[Open investigation]
    L --> M[Add notes and update status]
    M --> N[Record audit events]
    N --> O[Batch audit events]
    O --> P[Calculate Merkle root]
    P --> Q[Anchor root on Sepolia]
    Q --> R[Verify audit-event integrity]
```

### Process explained

1.  **Transaction ingestion:** A client submits transaction details
    through the GraphQL API.
2.  **Validation and duplicate prevention:** The API validates the input
    and checks whether the transaction has already been received.
3.  **Persistence:** The transaction is stored in PostgreSQL.
4.  **Rule evaluation:** The rules engine evaluates transaction
    attributes against configured risk indicators and records triggered
    rules.
5.  **Machine-learning assessment:** The API sends relevant transaction
    data to the Python FastAPI service, which returns a prediction.
6.  **Risk combination:** Available rule and model signals are combined
    into an overall assessment and risk level. If the ML service is
    unavailable, the workflow can fall back to rules-based assessment.
7.  **Alert generation:** If the assessment meets configured criteria,
    FinGuard creates a fraud alert linked to the transaction.
8.  **Analyst review:** An analyst reviews the alert, transaction
    details, and risk assessment.
9.  **Investigation:** The analyst opens an investigation, adds notes,
    and updates its status as the case progresses.
10. **Audit recording:** Important investigation actions are written to
    audit-event records in the database.
11. **Blockchain anchoring:** Audit events are grouped into a batch.
    Their hashes are represented by a Merkle root, which is submitted to
    the `FraudAuditRegistry` smart contract on the Sepolia test network.
12. **Integrity verification:** FinGuard checks whether an audit event
    still matches the evidence represented by the anchored Merkle root.
    Altered data should fail verification.

## Architecture

``` mermaid
flowchart LR
    Analyst[Fraud analyst] --> Web[Next.js web application]
    Web --> API[Node.js GraphQL API]
    API --> DB[(PostgreSQL)]
    API --> Rules[Risk rules engine]
    API --> ML[Python FastAPI ML service]
    API --> Audit[Audit and Merkle service]
    Audit --> Chain[FraudAuditRegistry on Sepolia]
```

  -----------------------------------------------------------------------
  Component                           Responsibility
  ----------------------------------- -----------------------------------
  Next.js frontend                    Dashboard and analyst-facing
                                      workspace

  Node.js / TypeScript API            GraphQL API, transaction workflow,
                                      risk orchestration, investigations,
                                      and audit operations

  PostgreSQL                          Stores transactions, assessments,
                                      alerts, investigations, notes, and
                                      audit events

  Prisma                              ORM, schema management, migrations,
                                      and typed database access

  Python FastAPI                      Hosts the machine-learning
                                      inference endpoint

  Rules engine                        Evaluates deterministic risk
                                      indicators

  Solidity contract                   Stores audit batch commitments on
                                      Sepolia

  Ethers / Hardhat                    Contract integration, development,
                                      deployment, and tests
  -----------------------------------------------------------------------

## Technology stack

-   **Frontend:** Next.js, React, TypeScript
-   **Backend:** Node.js, TypeScript, Apollo Server, GraphQL
-   **Database:** PostgreSQL
-   **ORM:** Prisma
-   **Machine learning:** Python, FastAPI, scikit-learn, Random Forest
-   **Blockchain:** Solidity, Hardhat, Ethers.js, Sepolia
-   **Local development:** Docker and Docker Compose

The current ML service uses a Random Forest model and
development/synthetic data. Its predictions are demonstrative, not
validated production fraud decisions.

## Project structure

``` text
finguard-phase1/
├── blockchain/                  # Hardhat project and Solidity contract
│   ├── contracts/
│   ├── scripts/
│   └── test/
├── ml-service/                  # Python FastAPI inference service
├── prisma/                      # Prisma schema and migrations
├── scripts/                     # Local project scripts
├── src/
│   ├── blockchain/              # Backend TypeScript blockchain integration
│   ├── domain/                  # Risk and domain logic
│   ├── index.ts                 # API server entry point
│   ├── resolvers.ts              # GraphQL resolvers
│   └── schema.graphql           # GraphQL schema
├── web/                         # Next.js frontend
├── .env                         # Local environment variables (not committed)
└── package.json
```

## Run locally

### Prerequisites

-   Node.js 22 or compatible version
-   npm
-   Python 3
-   Docker Desktop with Docker Compose
-   Git

### 1. Clone and install

``` bash
git clone <your-repository-url>
cd finguard-phase1
npm install
```

### 2. Configure the root environment

Create `.env` in the project root:

``` env
NODE_ENV=development
PORT=4000
DATABASE_URL=postgresql://finguard:finguard_local@localhost:5432/finguard?schema=public
ML_SERVICE_URL=http://localhost:8000

SEPOLIA_RPC_URL=
DEPLOYER_PRIVATE_KEY=
FINGUARD_AUDIT_CONTRACT_ADDRESS=

JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_DAYS=7
```

Supply your own values. Generate separate strong JWT secrets. Use a
dedicated test wallet for Sepolia. Never commit `.env`, private keys,
RPC credentials, or other secrets.

### 3. Start PostgreSQL

From the project root:

``` bash
docker compose up -d
```

### 4. Generate Prisma Client and apply migrations

``` bash
npx prisma generate
npx prisma migrate dev
```

To inspect the database during development:

``` bash
npx prisma studio
```

### 5. Start the GraphQL API

``` bash
npm run dev
```

The API is configured to run at `http://localhost:4000/`.

### 6. Start the ML service

In a separate terminal:

``` bash
cd ml-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

The root `.env` should contain `ML_SERVICE_URL=http://localhost:8000`.
Follow the files in `ml-service` if the dependency or model setup
differs in your checkout.

### 7. Start the frontend

In another terminal:

``` bash
cd web
npm install
```

Create `web/.env.local`:

``` env
FINGUARD_API_URL=http://localhost:4000/
```

Then run:

``` bash
npm run dev
```

Next.js normally serves the frontend at `http://localhost:3000`.

### 8. Blockchain development

The Hardhat project is in the root `blockchain/` directory. Contract
deployment and interaction require a Sepolia RPC endpoint, a
testnet-funded wallet, and the deployed contract address. Use the
scripts and configuration in that directory for the exact compile, test,
and deployment commands. Never publish the deployer's private key.

## Configuration

  Variable                            Purpose
  ----------------------------------- -----------------------------------------
  `NODE_ENV`                          Runtime environment
  `PORT`                              GraphQL API port
  `DATABASE_URL`                      PostgreSQL connection string
  `ML_SERVICE_URL`                    Python inference service URL
  `SEPOLIA_RPC_URL`                   Sepolia JSON-RPC endpoint
  `DEPLOYER_PRIVATE_KEY`              Test wallet key for contract operations
  `FINGUARD_AUDIT_CONTRACT_ADDRESS`   Deployed audit registry contract
  `JWT_ACCESS_SECRET`                 Access-token signing secret
  `JWT_REFRESH_SECRET`                Separate refresh-session secret
  `ACCESS_TOKEN_TTL`                  Access-token lifetime
  `REFRESH_TOKEN_DAYS`                Refresh-session lifetime in days

## API overview

FinGuard exposes a GraphQL API. `src/schema.graphql` is the source of
truth for operations available in the current checkout.

The main domain operations include:

  -----------------------------------------------------------------------
  Area                                GraphQL operation
  ----------------------------------- -----------------------------------
  Health                              `health`

  Transactions                        `transactions`, `transaction`

  Transaction ingestion               `submitTransaction`

  Alerts                              `alerts`

  Investigations                      `investigations`, `investigation`

  Investigation workflow              `openInvestigation`,
                                      `addInvestigationNote`,
                                      `updateInvestigationStatus`

  Audit verification                  `verifyAuditEvent`

  Authentication                      `login`, `me`, `refreshSession`,
                                      `logout`

  User administration                 `createUser`
  -----------------------------------------------------------------------

Authentication and authorization are being integrated. Check the current
schema and resolver implementation before relying on any operation from
an external client.

## Blockchain audit verification

FinGuard uses blockchain for a focused purpose: anchoring evidence so
that audit-record integrity can be checked later.

The application does not need to put full transaction or customer
information on a public blockchain. Instead, it calculates hashes for
audit events, builds a Merkle tree, and anchors the resulting root to
the `FraudAuditRegistry` contract.

A Merkle proof allows the application to check whether an event belongs
to the committed batch. If the event data changes after anchoring, the
proof should no longer match the root.

**Important:** Sepolia is an Ethereum test network. Anchoring
demonstrates the integration; it is not a production deployment and does
not prove that the original event was truthful. It helps detect later
alteration of committed evidence.

## Security and limitations

FinGuard is a development and portfolio project, not a certified banking
or payment-processing product.

-   Keep credentials, database passwords, JWT secrets, and wallet keys
    outside source control.
-   Do not place personal or sensitive transaction data on a public
    blockchain.
-   Treat model output as a risk signal, not a final fraud
    determination.
-   Production use requires authentication, authorization, input
    validation, rate limiting, secure cookies, HTTPS, secrets
    management, and protected audit records.
-   Synthetic or development data may not represent real-world fraud
    patterns, class imbalance, or changing attacker behaviour.
-   Model performance must be independently evaluated before any
    operational use.
-   Blockchain anchoring can reveal later changes to committed records,
    but cannot establish that the original information was accurate.

Listing a security control here does not mean it is already implemented.

## Project status

### Implemented

-   [x] PostgreSQL and Prisma local data layer
-   [x] GraphQL transaction ingestion
-   [x] Duplicate transaction prevention
-   [x] Rule-based risk assessment
-   [x] Python FastAPI ML inference service
-   [x] ML integration with rules-only fallback
-   [x] Risk assessments and fraud alerts
-   [x] Investigation creation, notes, and status updates
-   [x] Investigation audit-event recording
-   [x] Merkle batch anchoring to Sepolia
-   [x] Backend blockchain integration
-   [x] GraphQL audit-event verification
-   [x] Frontend audit-verification workflow
-   [x] Tamper test demonstrating failed verification after an audit
    record is changed

### In progress or planned

-   [ ] Complete authentication and session lifecycle
-   [ ] Enforce role-based access control throughout the API
-   [ ] Complete frontend login and protected routes
-   [ ] Expand automated API, ML, frontend, and end-to-end tests
-   [ ] Security hardening and production configuration
-   [ ] GitHub Actions CI/CD
-   [ ] Production Docker configuration
-   [ ] Cloud deployment and operational monitoring
-   [ ] Architecture, API, and demonstration documentation

## Future improvements

1.  Complete authentication, refresh-session rotation, and role-based
    access control.
2.  Expand unit, integration, and end-to-end test coverage.
3.  Improve rule configuration and explainability so analysts can see
    why a transaction was flagged.
4.  Add model evaluation, versioning, monitoring, and drift detection.
5.  Add case assignment, prioritisation, and investigation search.
6.  Improve audit batching, retry handling, failure recovery, and
    verification evidence.
7.  Build CI/CD pipelines and deploy to a cloud environment.
8.  Add structured logs, metrics, tracing, and operational monitoring.

## Project objective

FinGuard demonstrates an end-to-end financial fraud monitoring workflow:
from transaction ingestion and risk assessment to human investigation
and verifiable audit evidence. It brings together backend engineering,
API design, data persistence, applied machine learning, frontend
development, and blockchain integration in one application.
