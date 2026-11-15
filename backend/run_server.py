"""Entry point to run the iFind API with SelectorEventLoop on Windows for psycopg compatibility."""
import sys
import uvicorn

if __name__ == "__main__":
    loop_setting = "asyncio:SelectorEventLoop" if sys.platform == "win32" else "auto"
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, loop=loop_setting)
