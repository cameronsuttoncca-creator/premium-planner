# The language model JARVIS finds things in your papers with

- `minilm.onnx`: all-MiniLM-L6-v2 by the Sentence Transformers project, made smaller (8-bit) and turned into ONNX by
  Xenova: https://huggingface.co/Xenova/all-MiniLM-L6-v2
- `minilm-words.txt`: its list of words.

License: Apache 2.0 (https://www.apache.org/licenses/LICENSE-2.0). Nothing in either file was changed here.

It turns a text into 384 numbers, so that texts that mean the same are close together. It can't write or answer
anything. It runs on your device; only devices that turn on “Reads your papers” download it (see `../meaning.js`).
