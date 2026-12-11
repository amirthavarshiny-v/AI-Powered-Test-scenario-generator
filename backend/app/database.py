

import os
from pymongo import MongoClient
from pymongo.errors import ConnectionFailure

MONGO_URI = os.getenv(
    "MONGO_URI",
    "mongodb://localhost:27017/"
)

client = MongoClient(
    MONGO_URI,
    serverSelectionTimeoutMS=5000
)

db = client["scenarioai_db"]
projects_collection = db["projects"]


def check_database_connection():
    try:
        client.admin.command("ping")
        print("MongoDB connection successful!")
        return True
    except ConnectionFailure as error:
        print(f"MongoDB connection failed: {error}")
        return False

