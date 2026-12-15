
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    classification_report,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

RANDOM_STATE = 42
SAMPLES = 20000

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "fraud_model.joblib"
METRICS_PATH = BASE_DIR / "model_metrics.json"


def generate_dataset():
    rng = np.random.default_rng(RANDOM_STATE)

    amount_minor = rng.lognormal(
        mean=9.0,
        sigma=1.2,
        size=SAMPLES,
    ).astype(int)

    velocity = rng.poisson(
        lam=2.0,
        size=SAMPLES,
    )

    countries = np.array([
        "GB", "US", "NG", "DE", "FR", "IN"
    ])

    country_code = rng.choice(
        countries,
        size=SAMPLES,
        p=[0.55, 0.12, 0.08, 0.10, 0.08, 0.07],
    )

    categories = np.array([
        "GROCERIES",
        "RETAIL",
        "TRAVEL",
        "FOOD",
        "ENTERTAINMENT",
        "UNKNOWN",
    ])

    merchant_category = rng.choice(
        categories,
        size=SAMPLES,
        p=[0.30, 0.25, 0.12, 0.15, 0.13, 0.05],
    )

    high_value = amount_minor > 300000
    high_velocity = velocity >= 5
    unknown_merchant = merchant_category == "UNKNOWN"
    unusual_country = country_code == "NG"

    # Synthetic labels are generated from risk signals
    # with noise to avoid a perfectly deterministic dataset.
    risk_strength = (
        high_value.astype(int) * 2.0
        + high_velocity.astype(int) * 2.5
        + unknown_merchant.astype(int) * 1.5
        + unusual_country.astype(int) * 0.5
    )

    probability = 1 / (
        1 + np.exp(-(risk_strength - 3.5))
    )

    # Add a small amount of label noise.
    probability = np.clip(
        probability * 0.90 + 0.03,
        0.01,
        0.95,
    )

    labels = rng.binomial(1, probability)

    X = pd.DataFrame({
        "amount_minor": amount_minor,
        "transactions_last_hour": velocity,
        "country_code": country_code,
        "merchant_category": merchant_category,
    })

    y = labels

    return X, y


def train():
    X, y = generate_dataset()

    numeric_features = [
        "amount_minor",
        "transactions_last_hour",
    ]

    categorical_features = [
        "country_code",
        "merchant_category",
    ]

    preprocessing = ColumnTransformer(
        transformers=[
            ("categorical", OneHotEncoder(
                handle_unknown="ignore"
            ), categorical_features),
            ("numeric", "passthrough", numeric_features),
        ]
    )

    pipeline = Pipeline(
        steps=[
            ("preprocessing", preprocessing),
            (
                "classifier",
                RandomForestClassifier(
                    n_estimators=200,
                    max_depth=12,
                    min_samples_leaf=5,
                    class_weight="balanced",
                    random_state=RANDOM_STATE,
                    n_jobs=-1,
                ),
            ),
        ]
    )

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.20,
        random_state=RANDOM_STATE,
        stratify=y,
    )

    pipeline.fit(X_train, y_train)

    predictions = pipeline.predict(X_test)
    probabilities = pipeline.predict_proba(X_test)[:, 1]

    auc = roc_auc_score(y_test, probabilities)

    report = classification_report(
        y_test,
        predictions,
        output_dict=True,
        zero_division=0,
    )

    metrics = {
        "dataset": "synthetic",
        "samples": SAMPLES,
        "training_samples": len(y_train),
        "test_samples": len(y_test),
        "roc_auc": round(float(auc), 4),
        "classification_report": report,
    }

    joblib.dump(pipeline, MODEL_PATH)

    METRICS_PATH.write_text(
        json.dumps(metrics, indent=2)
    )

    print("Model training completed.")
    print(f"Model saved to: {MODEL_PATH}")
    print(f"ROC-AUC: {auc:.4f}")
    print(classification_report(
        y_test,
        predictions,
        zero_division=0,
    ))


if __name__ == "__main__":
    train()
