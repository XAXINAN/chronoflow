#!/usr/bin/env python3
"""Check patch generation and the Android Java patch reader without an Android build."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
JAVA_HOME = Path(os.environ['JAVA_HOME']) if os.environ.get('JAVA_HOME') else None
JAVA = str(JAVA_HOME / 'bin/java') if JAVA_HOME else 'java'
JAVAC = str(JAVA_HOME / 'bin/javac') if JAVA_HOME else 'javac'

with tempfile.TemporaryDirectory() as directory:
    tmp = Path(directory)
    harness = tmp / 'DeltaCheck.java'
    harness.write_text('''import java.io.File;
import com.chronocloud.chronoflow.update.DeltaPatch;
public class DeltaCheck {
  public static void main(String[] a) throws Exception {
    DeltaPatch.apply(new File(a[0]), new File(a[1]), new File(a[2]), Long.parseLong(a[3]));
  }
}''')
    subprocess.run([JAVAC, '-J-Xmx128m', '-d', str(tmp), str(ROOT / 'app/frontend/mobile/native/update/DeltaPatch.java'), str(harness)], check=True)
    old = os.urandom(180000)
    new = b'prefix' + old[:90000] + b'new content' + old[90000:]
    (tmp / 'old').write_bytes(old)
    (tmp / 'new').write_bytes(new)
    subprocess.run([sys.executable, str(ROOT / 'scripts/create-android-delta.py'), str(tmp / 'old'), str(tmp / 'new'), str(tmp / 'patch')], check=True, stdout=subprocess.DEVNULL)
    cmd = [JAVA, '-Xmx64m', '-cp', str(tmp), 'DeltaCheck', str(tmp / 'old'), str(tmp / 'patch'), str(tmp / 'result'), str(len(new))]
    subprocess.run(cmd, check=True)
    assert (tmp / 'result').read_bytes() == new
    patch = (tmp / 'patch').read_bytes()
    (tmp / 'patch').write_bytes(patch[:-3])
    assert subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode != 0
    print('Android delta round-trip and truncated patch checks passed')
