"""Export a working-tree OpenAPI contract, optionally including disabled AI routes."""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ai-enabled", action="store_true", help="include the conditional /ai/* routes")
    parser.add_argument("--output", default="contracts/openapi-ai-disabled.json")
    args = parser.parse_args()
    os.environ["AI_CHAT_ENABLED"] = "true" if args.ai_enabled else "false"

    from app.main import app

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(app.openapi(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {output} ({len(app.openapi()['paths'])} paths)")


if __name__ == "__main__":
    main()
