type MessagePayload = Record<string, unknown>;

type ExtensionMessage<T extends string, P = unknown> = {
  type: T;
  payload?: P;
};

export function sendMessage<T = unknown>(message: ExtensionMessage<string, MessagePayload>): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(err);
        return;
      }
      resolve(response as T);
    });
  });
}
