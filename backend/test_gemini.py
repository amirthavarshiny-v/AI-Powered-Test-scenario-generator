

from app.gemini_service import test_gemini_connection

try:
    result = test_gemini_connection()
    print("\nGemini Response:")
    print(result)

except Exception as error:
    print("\nGemini connection failed:")
    print(error)
