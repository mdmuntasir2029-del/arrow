import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

_DEFAULT_DB = "sqlite:////data/arrow.db" if os.path.isdir("/data") else "sqlite:///./arrow.db"
DATABASE_URL = os.getenv("DATABASE_URL", _DEFAULT_DB)
# Railway PostgreSQL URLs use the deprecated "postgres://" scheme; SQLAlchemy requires "postgresql://"
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

# Use SQLite specific arguments if SQLite is active
if DATABASE_URL.startswith("sqlite"):
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    engine = create_engine(DATABASE_URL)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

# Dependency to get db session in FastAPI routes
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
