export type Format = { id: Format["illustration"]; title: string; description: string; color: string; illustration: 'worksheet' | 'cards' | 'quiz' | 'interactive' }

export const formats: Format[] = [
  { id: 'worksheet', title: 'Рабочий лист', description: 'Задания и упражнения для ваших уроков', color: 'lilac', illustration: 'worksheet' },
  { id: 'cards', title: 'Карточки с заданиями', description: 'Короткие задания для повторения и практики', color: 'peach', illustration: 'cards' },
  { id: 'quiz', title: 'Тест или проверочная', description: 'Проверьте знания и закрепите материал', color: 'blue', illustration: 'quiz' },
  { id: 'interactive', title: 'Интерактивный тренажёр', description: 'Увлекательная практика в своём темпе', color: 'mint', illustration: 'interactive' },
]
