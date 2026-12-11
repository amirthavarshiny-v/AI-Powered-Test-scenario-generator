
from app.database import check_database_connection, db

if check_database_connection():
    print("Database name:", db.name)
    print("Collections:", db.list_collection_names())
else:
    print("Please check MongoDB Compass and MongoDB Server.")
