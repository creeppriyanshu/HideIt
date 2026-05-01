const MAGIC = "HIDEIT1";
const HEADER_SIZE = 16;
const SALT_SIZE = 16;
const IV_SIZE = 12;

const encodeImageInput = document.getElementById("encodeImageInput");
const secretMessageEl = document.getElementById("secretMessage");
const textFileInput = document.getElementById("textFileInput");
const encodePasswordEl = document.getElementById("encodePassword");
const encodeBtn = document.getElementById("encodeBtn");
const downloadLink = document.getElementById("downloadLink");
const encodeStatus = document.getElementById("encodeStatus");

const decodeImageInput = document.getElementById("decodeImageInput");
const decodePasswordEl = document.getElementById("decodePassword");
const decodeBtn = document.getElementById("decodeBtn");
const decodeStatus = document.getElementById("decodeStatus");
const decodedMessageEl = document.getElementById("decodedMessage");

const encodeImageDrop = document.getElementById("encodeImageDrop");
const textFileDrop = document.getElementById("textFileDrop");
const decodeImageDrop = document.getElementById("decodeImageDrop");

const originalCanvas = document.getElementById("originalCanvas");
const encodedCanvas = document.getElementById("encodedCanvas");
const diffCanvas = document.getElementById("diffCanvas");

let uploadedTextFileContent = "";

setupDropZone(encodeImageDrop, ["image/png", "image/jpeg"], (file) => {
  assignFileToInput(encodeImageInput, file);
  setStatus(encodeStatus, `Loaded carrier image: ${file.name}`, false);
});

setupDropZone(textFileDrop, ["text/plain"], async (file) => {
  assignFileToInput(textFileInput, file);
  uploadedTextFileContent = await file.text();
  setStatus(encodeStatus, `Loaded text file: ${file.name}`, false);
});

setupDropZone(decodeImageDrop, ["image/png", "image/jpeg"], (file) => {
  assignFileToInput(decodeImageInput, file);
  setStatus(decodeStatus, `Loaded encoded image: ${file.name}`, false);
});

textFileInput.addEventListener("change", async () => {
  const file = textFileInput.files?.[0];
  if (!file) {
    uploadedTextFileContent = "";
    return;
  }
  uploadedTextFileContent = await file.text();
  setStatus(encodeStatus, "Text file loaded. It will be used if message box is empty.", false);
});

encodeBtn.addEventListener("click", async () => {
  try {
    clearStatus(encodeStatus);
    const imageFile = encodeImageInput.files?.[0];
    if (!imageFile) {
      throw new Error("Please upload a carrier image for encoding.");
    }

    const typedMessage = secretMessageEl.value.trim();
    const message = typedMessage || uploadedTextFileContent;
    if (!message) {
      throw new Error("Please provide a secret message or a text file.");
    }

    const password = encodePasswordEl.value;
    const payload = await createPayload(message, password);
    const { imageData, width, height } = await loadImageDataFromFile(imageFile);
    const capacityBytes = Math.floor((imageData.data.length / 8) * 0.75);
    if (payload.length > capacityBytes) {
      throw new Error(
        `Message too large for this image. Needed ${payload.length} bytes, capacity is ${capacityBytes} bytes.`,
      );
    }

    const encodedImageData = embedPayloadInImage(imageData, payload);

    // Self-check: ensure the payload can be extracted immediately after embedding.
    const verifyPayload = extractPayloadFromImage(encodedImageData);
    await decodePayloadToMessage(verifyPayload, password);

    const dataUrl = imageDataToPngDataUrl(encodedImageData, width, height);

    drawCanvas(originalCanvas, imageData);
    drawCanvas(encodedCanvas, encodedImageData);
    drawDiffCanvas(diffCanvas, imageData, encodedImageData);

    downloadLink.href = dataUrl;
    downloadLink.classList.remove("disabled");
    setStatus(encodeStatus, "Message encoded successfully. Download your image.", false);
  } catch (err) {
    setStatus(encodeStatus, err.message || "Encoding failed.", true);
    downloadLink.removeAttribute("href");
    downloadLink.classList.add("disabled");
  }
});

decodeBtn.addEventListener("click", async () => {
  try {
    clearStatus(decodeStatus);
    decodedMessageEl.value = "";

    const imageFile = decodeImageInput.files?.[0];
    if (!imageFile) {
      throw new Error("Please upload an encoded image for decoding.");
    }

    const { imageData } = await loadImageDataFromFile(imageFile);
    const payload = extractPayloadFromImage(imageData);
    const message = await decodePayloadToMessage(payload, decodePasswordEl.value);

    decodedMessageEl.value = message;
    setStatus(decodeStatus, "Message decoded successfully.", false);
  } catch (err) {
    setStatus(decodeStatus, err.message || "Decoding failed.", true);
  }
});

function setStatus(el, text, isError) {
  el.textContent = text;
  el.classList.toggle("error", Boolean(isError));
  el.classList.toggle("ok", !isError);
}

function clearStatus(el) {
  el.textContent = "";
  el.classList.remove("error", "ok");
}

function imageDataToPngDataUrl(imageData, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/png");
}

function drawCanvas(canvas, imageData) {
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext("2d");
  ctx.putImageData(imageData, 0, 0);
}

function drawDiffCanvas(canvas, original, encoded) {
  const diff = new ImageData(original.width, original.height);
  const a = original.data;
  const b = encoded.data;
  for (let i = 0; i < a.length; i += 4) {
    const changed = a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2];
    const value = changed ? 255 : 0;
    diff.data[i] = value;
    diff.data[i + 1] = value;
    diff.data[i + 2] = value;
    diff.data[i + 3] = 255;
  }
  drawCanvas(canvas, diff);
}

async function loadImageDataFromFile(file) {
  const dataUrl = await fileToDataUrl(file);
  const image = await dataUrlToImage(dataUrl);
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  // Use an opaque white background to avoid alpha/premultiplication rounding issues
  // that can alter least significant bits across some browsers and images.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.drawImage(image, 0, 0);
  const imageData = ctx.getImageData(0, 0, image.width, image.height);
  // Normalize alpha channel for stable RGB reconstruction.
  for (let i = 3; i < imageData.data.length; i += 4) {
    imageData.data[i] = 255;
  }
  return { imageData, width: image.width, height: image.height };
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Unable to read file."));
    reader.readAsDataURL(file);
  });
}

function dataUrlToImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Unable to load image."));
    image.src = dataUrl;
  });
}

function embedPayloadInImage(imageData, payloadBytes) {
  const output = new ImageData(
    new Uint8ClampedArray(imageData.data),
    imageData.width,
    imageData.height,
  );
  const channels = output.data;

  let bitIndex = 0;
  for (let i = 0; i < channels.length && bitIndex < payloadBytes.length * 8; i += 1) {
    if ((i + 1) % 4 === 0) {
      continue;
    }
    const byte = payloadBytes[Math.floor(bitIndex / 8)];
    const bit = (byte >> (7 - (bitIndex % 8))) & 1;
    channels[i] = (channels[i] & 0xfe) | bit;
    bitIndex += 1;
  }

  if (bitIndex < payloadBytes.length * 8) {
    throw new Error("Image does not have enough capacity.");
  }
  return output;
}

function extractPayloadFromImage(imageData) {
  const bits = [];
  const channels = imageData.data;
  for (let i = 0; i < channels.length; i += 1) {
    if ((i + 1) % 4 === 0) {
      continue;
    }
    bits.push(channels[i] & 1);
  }

  const allBytes = bitsToBytes(bits);
  if (allBytes.length < HEADER_SIZE) {
    throw new Error("No valid payload found in image.");
  }

  const header = allBytes.slice(0, HEADER_SIZE);
  const magic = new TextDecoder().decode(header.slice(0, 7));
  if (magic !== MAGIC) {
    throw new Error(
      "Magic marker mismatch. Use a freshly encoded HideIt PNG, avoid screenshots/forwarded/compressed copies, and hard refresh the page (Ctrl+F5) before re-encoding.",
    );
  }

  const flags = header[7];
  const lengthView = new DataView(header.buffer, header.byteOffset + 8, 4);
  const cipherLength = lengthView.getUint32(0, false);
  const saltLength = header[12];
  const ivLength = header[13];

  const totalSize = HEADER_SIZE + saltLength + ivLength + cipherLength;
  if (totalSize > allBytes.length) {
    throw new Error("Corrupted payload: length exceeds available data.");
  }

  return allBytes.slice(0, totalSize);
}

function bitsToBytes(bits) {
  const bytes = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i += 1) {
    let value = 0;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value << 1) | bits[i * 8 + bit];
    }
    bytes[i] = value;
  }
  return bytes;
}

async function createPayload(message, password) {
  const plainBytes = new TextEncoder().encode(message);
  const hasPassword = password.trim().length > 0;

  let cipherBytes = plainBytes;
  let salt = new Uint8Array(0);
  let iv = new Uint8Array(0);

  if (hasPassword) {
    salt = crypto.getRandomValues(new Uint8Array(SALT_SIZE));
    iv = crypto.getRandomValues(new Uint8Array(IV_SIZE));
    const key = await deriveAesKey(password, salt);
    const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plainBytes);
    cipherBytes = new Uint8Array(encrypted);
  }

  const payloadLength = HEADER_SIZE + salt.length + iv.length + cipherBytes.length;
  const payload = new Uint8Array(payloadLength);
  // Use subarray so writes mutate the original payload buffer.
  const header = payload.subarray(0, HEADER_SIZE);
  header.set(new TextEncoder().encode(MAGIC), 0);
  header[7] = hasPassword ? 1 : 0;
  new DataView(header.buffer, header.byteOffset + 8, 4).setUint32(0, cipherBytes.length, false);
  header[12] = salt.length;
  header[13] = iv.length;
  header[14] = 0;
  header[15] = 0;

  let offset = HEADER_SIZE;
  payload.set(salt, offset);
  offset += salt.length;
  payload.set(iv, offset);
  offset += iv.length;
  payload.set(cipherBytes, offset);
  return payload;
}

async function decodePayloadToMessage(payload, password) {
  const header = payload.slice(0, HEADER_SIZE);
  const encryptedFlag = header[7] === 1;
  const cipherLength = new DataView(header.buffer, header.byteOffset + 8, 4).getUint32(0, false);
  const saltLength = header[12];
  const ivLength = header[13];

  let offset = HEADER_SIZE;
  const salt = payload.slice(offset, offset + saltLength);
  offset += saltLength;
  const iv = payload.slice(offset, offset + ivLength);
  offset += ivLength;
  const cipherBytes = payload.slice(offset, offset + cipherLength);

  if (!encryptedFlag) {
    return new TextDecoder().decode(cipherBytes);
  }

  if (!password) {
    throw new Error("This message is encrypted. Please provide a password.");
  }

  try {
    const key = await deriveAesKey(password, salt);
    const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipherBytes);
    return new TextDecoder().decode(new Uint8Array(decrypted));
  } catch {
    throw new Error("Failed to decrypt. Password may be incorrect.");
  }
}

async function deriveAesKey(password, salt) {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256",
    },
    baseKey,
    {
      name: "AES-GCM",
      length: 256,
    },
    false,
    ["encrypt", "decrypt"],
  );
}

function setupDropZone(dropZoneEl, acceptedMimeTypes, onFile) {
  ["dragenter", "dragover"].forEach((eventName) => {
    dropZoneEl.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropZoneEl.classList.add("active");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    dropZoneEl.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropZoneEl.classList.remove("active");
    });
  });

  dropZoneEl.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (!file) {
      return;
    }
    const isTxtByName = file.name.toLowerCase().endsWith(".txt");
    const isAcceptedType = acceptedMimeTypes.includes(file.type);
    if (!(isAcceptedType || isTxtByName)) {
      return;
    }
    onFile(file);
  });
}

function assignFileToInput(inputEl, file) {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  inputEl.files = transfer.files;
}
