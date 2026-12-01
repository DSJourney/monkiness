// Reads the text out of a PDF. The reader is large, so it is only loaded when a PDF is imported.

/**
 * The text of every page, in the order the file stores it. For multi-column layouts that
 * order is not always reading order, which is why the result is shown for correction.
 */
export async function pdfToText(data: ArrayBuffer): Promise<string> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default

  // Only text is wanted: no font loading, no WebAssembly decoders, nothing fetched.
  const task = pdfjs.getDocument({
    data,
    disableFontFace: true,
    useWasm: false,
    useWorkerFetch: false,
  })
  const pdf = await task.promise
  const pages: string[] = []
  for (let number = 1; number <= pdf.numPages; number++) {
    const content = await (await pdf.getPage(number)).getTextContent()
    let text = ''
    for (const item of content.items) {
      if ('str' in item) text += item.str + (item.hasEOL ? '\n' : '')
    }
    pages.push(text.trim())
  }
  await task.destroy()
  return pages.join('\n\n').replace(/[ \t]+\n/g, '\n').trim()
}
