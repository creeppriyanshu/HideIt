# HideIt

HideIt is a browser-based steganography app that hides secret messages in images using LSB (least significant bit) embedding.

## Features

- Encode text into PNG/JPG carrier images
- Decode hidden text from encoded images
- Optional password protection with AES-GCM encryption
- Text file input support (`.txt`)
- Visual diff canvas for original vs encoded image
- Drag-and-drop support for image and text uploads

## Run locally

1. Open terminal in `d:/HideIt`
2. Start a local server:

```powershell
python -m http.server 5500
```

3. Open:

`http://localhost:5500`

## Usage

- **Encode**
  - Add carrier image
  - Add secret text (or drop a `.txt` file)
  - Optionally add password
  - Encode and download PNG output

- **Decode**
  - Add encoded image
  - Enter password if encryption was used
  - Decode to reveal message

## Notes

- Encoding output is always PNG to preserve hidden bits.
- JPG should be used as input only, not as output, due to lossy compression.
