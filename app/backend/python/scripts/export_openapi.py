"""Export a working-tree OpenAPI contract, for the Python service."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="contracts/openapi.json")
    args = parser.parse_args()

    from app.main import app

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(app.openapi(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {output} ({len(app.openapi()['paths'])} paths)")


if __name__ == "__main__":
    main()
