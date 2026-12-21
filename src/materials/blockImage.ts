export function readBlockImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Не удалось прочитать изображение. Попробуйте выбрать другой файл.'))
    reader.readAsDataURL(file)
  })
}
