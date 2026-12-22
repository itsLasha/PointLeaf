# PointLeaf 2.0.0 · CPU & memory / Нагрузка и память

[English](../README.md) · [Русский](../README.ru.md) · [Benchmark source](../tests/bench.cjs)

Windows 10.0.26300 · Chromium 143.0.7499.4 (headless) · Node.js 24.19.0 · 16 logical processors

| Run / Запуск | PointLeaf | Seconds / Секунды | CPU, % of 1 core / % ядра | Private memory / Частная память, MiB |
|---:|---|---:|---:|---:|
| 1 | Off | 15.59 | 3.63 | 212.42 |
| 2 | On  | 15.58 | 3.81 | 237.03 |
| 3 | On  | 15.57 | 4.02 | 235.98 |
| 4 | Off | 15.63 | 3.94 | 211.58 |
| 5 | Off | 15.60 | 3.75 | 209.88 |
| 6 | On  | 15.59 | 3.84 | 232.04 |
| **Median / Медиана** | **Off** | | **3.75** | **211.58** |
| **Median / Медиана** | **On** | | **3.84** | **235.98** |
| **Difference / Разница** | | | **+0.08 pp** | **+24.41** |

Differences are calculated before rounding. / Разница вычислена до округления.

## Method

Run `npm run bench` after [development setup](../README.md#build-and-test). Each trial uses a new Chromium profile, a local test page with a 320 × 180 canvas stream at 5 fps, and a closed popup. Enabled trials use auto-claim with one synthetic claim during warm-up to load the WASM and start the timer. No real Twitch traffic or login is involved.

The script measures the browser process group reported by Chromium. CPU is the change in process CPU time divided by wall time, with 100% equal to one logical CPU. Memory is the average of three sums of Windows PrivateMemorySize64, in MiB. Private bytes include committed memory that may not be resident in RAM. This comparison includes the cost of enabling the extension in the browser. It cannot isolate individual functions.

Three runs per condition give a rough comparison. CPU ranges overlap. Live video, chat, other extensions, more channels, keeping tabs in memory and opening the popup can all change these numbers.

## Методика

После [установки зависимостей](../README.ru.md#сборка-и-тесты) выполните `npm run bench` в Windows. Каждый запуск использовал новый профиль Chromium и локальную страницу с потоком 320 × 180 при 5 кадрах в секунду. Панель оставалась закрытой. В запусках с PointLeaf во время прогрева автосбор нажимал одну тестовую кнопку, чтобы загрузить WASM и запустить таймер. Вход на Twitch и сетевой просмотр не использовались.

Скрипт учитывает группу процессов браузера по данным Chromium. Время работы процессора делится на длительность замера. За 100% принята загрузка одного логического процессора. Для памяти усреднены три замера суммарного показателя Windows PrivateMemorySize64 в МиБ. Часть выделенной памяти может находиться вне физической ОЗУ. Результат включает расходы самого браузера на подключение расширения.

Три запуска для каждого режима дают приблизительную оценку. Диапазоны нагрузки на процессор пересекаются. На реальном стриме результаты зависят от видео, чата, других расширений, числа каналов, защиты от выгрузки и открытой панели.
