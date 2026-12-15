import os
import socket
import sys
from pathlib import Path

import webview

APP_NAME = "ROD"
WINDOW_TITLE = "РОД — от кремня до звёзд"
PREFERRED_PORT = 43821


def get_game_dir() -> Path:
    """Ищет папку с index.html и в собранном EXE, и при запуске из исходников."""
    candidates: list[Path] = []
    if getattr(sys, "frozen", False):
        base = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
        candidates.extend([base / "game", base, Path(sys.executable).resolve().parent])
    else:
        here = Path(__file__).resolve().parent
        candidates.extend([here, here.parent])

    for path in candidates:
        if (path / "index.html").is_file():
            return path

    raise FileNotFoundError(
        f"Не найден файл игры index.html. Проверено: {', '.join(map(str, candidates))}"
    )


def pick_port(preferred: int) -> int:
    """
    Предпочитает постоянный порт, чтобы сохранялся origin для localStorage.
    Если он уже занят — подбирает свободный, чтобы лаунчер не падал.
    """
    for port in (preferred, *range(preferred + 1, preferred + 10)):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main() -> None:
    is_frozen = getattr(sys, "frozen", False)
    game_dir = get_game_dir()
    index_file = game_dir / "index.html"

    app_data = Path(os.environ.get("APPDATA", str(Path.home()))) / APP_NAME
    storage_dir = app_data / "webview"
    storage_dir.mkdir(parents=True, exist_ok=True)

    # Разрешаем скачивание .json-сейвов и убираем авто-открытие DevTools
    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
    webview.settings["OPEN_DEVTOOLS_IN_DEBUG"] = False

    port = pick_port(PREFERRED_PORT)

    webview.create_window(
        title=WINDOW_TITLE,
        url=str(index_file),
        width=1440,
        height=900,
        min_size=(1024, 700),
        background_color="#14100d",  # --bg0 из style.css, без белой вспышки при старте
    )

    webview.start(
        debug=not is_frozen,  # В dev-режиме F12 откроет DevTools по нажатию
        http_server=True,
        http_port=port,
        private_mode=False,
        storage_path=str(storage_dir),
    )


if __name__ == "__main__":
    main()