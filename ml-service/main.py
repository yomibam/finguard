
from pathlib import Path

import joblib
import pandas as pd

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "fraud_model.joblib"

app = FastAPI(
    title="FinGuard ML Service",
    description="Machine learning fraud prediction API",
    version="1.0.0",
)

model = None


class TransactionFeatures(BaseModel):
    amount_minor: int = Field(gt=0)
    transactions_last_hour: int = Field(ge=0)
    country_code: str = Field(min_length=2, max_length=2)
    merchant_category: str = Field(min_length=1)


@app.on_event("startup")
def load_model():
    global model

    if not MODEL_PATH.exists():
        raise RuntimeError(
            "Model not found. Run python train.py first."
        )

    model = joblib.load(MODEL_PATH)


@app.get("/health")
def health():
    return {
        "service": "FinGuard ML",
        "status": "healthy",
        "model_loaded": model is not None,
    }


@app.post("/predict")
def predict(transaction: TransactionFeatures):
    if model is None:
        raise HTTPException(
            status_code=503,
            detail="ML model is not available.",
        )

    features = pd.DataFrame([{
    "amount_minor": transaction.amount_minor,
    "transactions_last_hour": transaction.transactions_last_hour,
    "country_code": transaction.country_code.upper(),
    "merchant_category": transaction.merchant_category.upper(),
    }])

    fraud_probability = float(
        model.predict_proba(features)[0][1]
    )

    return {
        "fraud_probability": round(
            fraud_probability, 4
        ),
        "prediction": (
            "FRAUD" if fraud_probability >= 0.5
            else "LEGITIMATE"
        ),
        "model_version": "random-forest-v1",
    }
