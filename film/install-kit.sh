#!/usr/bin/env bash
# Installs the drawing kit of the showpieces and the long video (film/requirements.txt, about 100 MB).
# setup.sh starts it in the background: on a slow line it takes longer than a command may run, and a
# half-finished install used to mean "no showpiece today" without anybody noticing. Finished downloads
# stay in pip's cache, so every new try goes on where the last one stopped.
cd "$(dirname "$0")" || exit 1
exec 9>/tmp/toki-kit.lock
flock -n 9 || exit 0 # one install at a time
STATE=/tmp/toki-kit.state
here() { python3 -c "import skia, cv2, numpy, scipy.signal" 2>/dev/null; }
echo "installing $$" > "$STATE"
# skia loads the system's EGL / GL libraries, which some cloud images do not have; pip cannot bring them.
if ! ldconfig -p | grep -q 'libEGL\.so\.1' || ! ldconfig -p | grep -q 'libGL\.so\.1'; then
  (timeout 300 apt-get update -qq; timeout 300 apt-get install -y -qq libegl1 libgl1 fontconfig) >/dev/null 2>&1 || echo "drawing kit: libegl1 / libgl1 could not be installed"
fi
for try in 1 2 3; do
  if here; then echo ready > "$STATE"; echo "drawing kit: ready"; exit 0; fi
  echo "drawing kit: try $try, $(date +%T)"
  timeout 900 python3 -m pip install --break-system-packages --retries 5 --timeout 60 -r requirements.txt 9>&-
done
if here; then echo ready > "$STATE"; echo "drawing kit: ready"; exit 0; fi
echo failed > "$STATE"; echo "drawing kit: could not be installed"; exit 1
