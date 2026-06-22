let cryptoKey = null;

onmessage = async (event) => {
  if (event.data.type === 'setKey') {
    try {
      const keyStr = atob(event.data.key);
      const keyBuffer = new Uint8Array(keyStr.length);
      for (let i = 0; i < keyStr.length; i++) {
        keyBuffer[i] = keyStr.charCodeAt(i);
      }
      cryptoKey = await crypto.subtle.importKey(
        'raw',
        keyBuffer,
        { name: 'AES-GCM' },
        false,
        ['encrypt', 'decrypt']
      );
    } catch (e) {
      console.error('[E2EE Worker] Failed to import key', e);
    }
  }
};

onrtctransform = (event) => {
  const transformer = event.transformer;
  const options = transformer.options || {};
  const isEncode = options.operation === 'encode';

  const transformStream = new TransformStream({
    async transform(frame, controller) {
      if (!cryptoKey) {
        controller.enqueue(frame);
        return;
      }

      if (isEncode) {
        await encodeFrame(frame, controller);
      } else {
        await decodeFrame(frame, controller);
      }
    }
  });

  transformer.readable.pipeThrough(transformStream).pipeTo(transformer.writable);
};

async function encodeFrame(frame, controller) {
  try {
    const payload = new Uint8Array(frame.data);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      cryptoKey,
      payload
    );

    const newPayload = new Uint8Array(iv.length + encrypted.byteLength);
    newPayload.set(iv, 0);
    newPayload.set(new Uint8Array(encrypted), iv.length);
    frame.data = newPayload.buffer;
    controller.enqueue(frame);
  } catch (e) {
    // Drop frame on error
  }
}

async function decodeFrame(frame, controller) {
  try {
    const payload = new Uint8Array(frame.data);
    if (payload.length <= 12) {
      controller.enqueue(frame);
      return;
    }
    const iv = payload.slice(0, 12);
    const ciphertext = payload.slice(12);
    
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      cryptoKey,
      ciphertext
    );
    frame.data = decrypted;
    controller.enqueue(frame);
  } catch (e) {
    // Drop frame on error (decryption failure)
  }
}
