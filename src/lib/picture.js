// Turns a photo you pick into a small picture that can be saved with your data (Step 231).

/** The size to draw a picture at so it fits in max × max, never bigger than it is. */
export function fitInside(width, height, max) {
  const k = Math.min(1, max / Math.max(width, height))
  return [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))]
}

/** A photo as a small JPEG data address (about 20 KB at 360 px). Throws when the file isn't a picture the browser can read. */
export async function shrinkPicture(file, max = 360) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    ;[canvas.width, canvas.height] = fitInside(img.naturalWidth, img.naturalHeight, max)
    const pen = canvas.getContext('2d')
    pen.fillStyle = '#fff' // a see-through picture gets a white page, not black
    pen.fillRect(0, 0, canvas.width, canvas.height)
    pen.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.8)
  } finally {
    URL.revokeObjectURL(url)
  }
}
