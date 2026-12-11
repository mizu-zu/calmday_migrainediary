import { test, expect } from '@playwright/test';
import { DateTime } from 'luxon';
test('Регистрация → 6 таблеток → приступ → 5 → расписание → аналитика → мобильный экран', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const email = `browser-${Date.now()}@example.test`,
    password = 'BrowserTest2027!';
  await page.goto('/');
  await page.getByRole('button', { name: 'Нет аккаунта? Зарегистрироваться' }).click();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByLabel('Часовой пояс', { exact: true }).fill('Europe/Moscow');
  await page.getByRole('button', { name: 'Создать аккаунт', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Мой дневник' })).toBeVisible();
  await page.getByRole('link', { name: 'Аптечка', exact: true }).click();
  await page.getByRole('button', { name: 'Добавить препарат', exact: true }).click();
  await page.getByLabel('Название препарата', { exact: true }).fill('Тестовый триптан');
  await page.getByLabel('Категория', { exact: true }).selectOption('triptan');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.getByRole('button', { name: 'Добавить покупку', exact: true }).click();
  await page.getByLabel('Количество таблеток в пачке', { exact: true }).fill('6');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByText('6 из 6 табл.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Дневник', exact: true }).click();
  await page.getByRole('button', { name: 'Записать приступ', exact: true }).click();
  await page.getByLabel('Была аура', { exact: true }).check();
  await page.getByLabel('Зрительная', { exact: true }).check();
  await page.getByLabel('Сенсорная', { exact: true }).check();
  await page.getByRole('button', { name: 'Добавить приём', exact: true }).click();
  await page.getByLabel('Препарат *', { exact: true }).selectOption({ label: 'Тестовый триптан' });
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Аптечка', exact: true }).click();
  await expect(page.getByText('5 из 6 табл.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Расписания', exact: true }).click();
  await page.getByRole('button', { name: 'Создать расписание', exact: true }).click();
  await page
    .getByLabel('Препарат из аптечки *', { exact: true })
    .selectOption({ label: 'Тестовый триптан' });
  await page.getByLabel('Таблеток за приём *', { exact: true }).fill('1');
  await page.getByLabel('Периодичность *', { exact: true }).selectOption('2');
  await page.getByLabel('Местное время *', { exact: true }).fill('09:00');
  await page
    .getByLabel('Дата начала *', { exact: true })
    .fill(DateTime.now().setZone('Europe/Moscow').toISODate()!);
  await page.getByLabel('Завершение *', { exact: true }).selectOption('duration');
  await page.getByLabel('Длительность в календарных днях *', { exact: true }).fill('14');
  await page.getByRole('button', { name: 'Показать ближайшие даты', exact: true }).click();
  await expect(page.locator('.preview-dates .tag')).toHaveCount(7);
  await page.getByLabel('Я проверил(а)', { exact: false }).check();
  await page.getByRole('button', { name: 'Подтвердить и создать расписание', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Дневник', exact: true }).click();
  await page.getByRole('button', { name: 'Отметить приём', exact: true }).click();
  await page.getByRole('button', { name: 'Подтвердить', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Аналитика', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Тестовый триптан', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '2', exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/desktop-analytics.png', fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('link', { name: 'Дневник', exact: true }).click();
  await page.getByRole('button', { name: 'Записать приступ', exact: true }).click();
  await page.getByLabel('Была аура', { exact: true }).check();
  await page.getByRole('button', { name: 'Добавить приём', exact: true }).click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBeTruthy();
  expect(
    await page.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBeTruthy();
  await page.screenshot({ path: 'test-results/mobile-form.png', fullPage: true });
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Мой дневник' })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('.profile').click();
  await page.getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'С возвращением' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Мой дневник' })).toBeVisible();
  expect(errors).toEqual([]);
});
