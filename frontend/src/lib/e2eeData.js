export async function getCryptoKey(base64Key) {
  const keyStr = atob(base64Key);
  const keyBuffer = new Uint8Array(keyStr.length);
  for (let i = 0; i < keyStr.length; i++) {
    keyBuffer[i] = keyStr.charCodeAt(i);
  }
  return crypto.subtle.importKey(
    'raw',
    keyBuffer,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptData(cryptoKey, dataObj) {
  if (!cryptoKey) return null;
  const enc = new TextEncoder();
  const encoded = enc.encode(JSON.stringify(dataObj));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    encoded
  );
  
  const payload = new Uint8Array(iv.length + ciphertext.byteLength);
  payload.set(iv, 0);
  payload.set(new Uint8Array(ciphertext), iv.length);
  
  return btoa(String.fromCharCode(...payload));
}

export async function decryptData(cryptoKey, base64Cipher) {
  if (!cryptoKey) return null;
  try {
    const cipherStr = atob(base64Cipher);
    const payload = new Uint8Array(cipherStr.length);
    for (let i = 0; i < cipherStr.length; i++) {
      payload[i] = cipherStr.charCodeAt(i);
    }
    
    const iv = payload.slice(0, 12);
    const ciphertext = payload.slice(12);
    
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      cryptoKey,
      ciphertext
    );
    
    const dec = new TextDecoder();
    return JSON.parse(dec.decode(decrypted));
  } catch (err) {
    console.error('Decryption failed', err);
    return null;
  }
}
