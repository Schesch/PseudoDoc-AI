import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
export const revision = 'b6017569f7b66be49d21e418a36fae919b614907';
export const sizes = { 'encoder.onnx': 556162489, 'boundary-head.onnx': 8096614, 'tokenizer.json': 16035853 };
export const models = {
  'encoder.onnx': '7d35fc05090d85e70a87a34ad318eff5e85d3bdf990a83454bd443fcc104e58b',
  'boundary-head.onnx': 'c9940ee9e7ed9514319fe8aae3a4e14d35b16c957c193497ca544972ee0f78e3',
  'tokenizer.json': 'c62446df87ae18ec98b133f8f84fc449a07cc89bbf8ef192a4cb5f9c53777a7a',
};
export async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
