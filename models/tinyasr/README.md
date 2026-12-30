# tinyasr — распознавание речи для голосовых в боте

Файлы из [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr), коммит
[`c2e03f2`](https://github.com/dkaraush/tinyasr/tree/c2e03f26442ab2e4b9e14c3919a85eede2f86d84).
Модели в репозитории tinyasr сжаты gzip — здесь они распакованы, чтобы сервер не тратил время на
распаковку при каждом запуске. Читает их `src/lib/server/voice/asr.ts`.

| Файл              | Откуда                      | Что это                                      |
| ----------------- | --------------------------- | -------------------------------------------- |
| `tinyasr.wasm`    | `web/tinyasr.wasm`          | движок, однопоточная сборка WebAssembly      |
| `en-ru-uk.tzf`    | `models/en-ru-uk.tzf.gz`    | модель речи: английский, русский, украинский |
| `silero_vad.onnx` | `models/silero_vad.onnx.gz` | Silero VAD — где в записи речь, а где тишина |
| `tinylid.bin`     | `models/tinylid.bin.gz`     | tinylid — определяет язык по звуку (uk / ru) |

## Лицензия

tinyasr вместе с моделями распространяется по лицензии Apache 2.0 — её текст в [LICENSE](LICENSE).
Silero VAD — [MIT](https://github.com/snakers4/silero-vad). Модели обучены в основном на
[YODAS v3](https://huggingface.co/datasets/espnet/yodas3) (ESPnet, CC BY 3.0).

## Обновить

Скачать нужные файлы с нового коммита tinyasr, распаковать `.gz` и положить сюда под теми же
именами. Проверить: `npm test`, затем отправить боту голосовое.
