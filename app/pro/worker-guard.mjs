const send = self.postMessage.bind(self);
let sealed = false;
self.postMessage = (message, ...rest) => {
  if (!sealed && message.result?.loadAndWarmupMs !== undefined) {
    const block = () => {
      throw Error('Netzwerk während der Dokumentsitzung gesperrt');
    };
    for (const key of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'])
      Object.defineProperty(self, key, { value: block, configurable: false, writable: false });
    sealed = true;
  }
  send(message, ...rest);
};
await import('__MODEL_WORKER__');
send({ boot: true });
