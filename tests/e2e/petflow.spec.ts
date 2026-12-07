import { expect, test } from '@playwright/test'
import { instant, localDay, weekday } from '../../src/model'

const base = '2026-12-07'
const target = localDay(base, 1)
const freeze = instant(base, 420)
const dimensions = [
  [375, 812],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1440, 900],
]
for (const [width, height] of dimensions) {
  test(`layout responsivo ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    for (const [path, title] of [
      ['', 'Visão geral'],
      ['agenda', 'Agenda'],
      ['whatsapp', 'WhatsApp'],
      ['transporte', 'Leva e Traz'],
      ['configuracoes', 'Configurações'],
    ]) {
      await page.goto(`/#/${path}`)
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      )
    }
    if (width === 1440 && process.env.PETFLOW_SCREENSHOT) {
      await page.goto('/')
      await page.screenshot({ path: process.env.PETFLOW_SCREENSHOT, fullPage: true })
    }
  })
}
test('fluxo WhatsApp → agenda → busca → banho → entrega → pacote → caixa', async ({ page }) => {
  await page.clock.install({ time: freeze })
  await page.goto('/')
  await page.getByRole('link', { name: 'Testar atendimento' }).click()
  const sim = page.getByRole('dialog', { name: 'Simulador de WhatsApp' })
  const say = async (text: string, reply: RegExp) => {
    await sim.getByRole('textbox', { name: 'Mensagem do cliente' }).fill(text)
    await sim.getByRole('button', { name: 'Enviar mensagem' }).click()
    await expect(sim.getByRole('log').locator('.bubble.assistant').last()).toContainText(reply)
  }
  await say('Quero marcar um banho amanhã para a Mel', /Qual horário/)
  await say('10h, vocês conseguem buscar ela?', /bairro Santana/)
  await say('Pode sim', /Um banho fica reservado/)
  await say('Confirmo', /Agendamento confirmado/)
  await sim.getByRole('button', { name: 'Fechar' }).click()
  await page.goto('/#/agenda')
  await page.getByLabel('Data da agenda').fill(target)
  await expect(page.getByRole('button', { name: 'Mel às 10:00, Confirmado' })).toBeVisible()
  await page.goto('/#/transporte')
  await page.getByLabel('Data da rota').fill(target)
  const trip = page
    .locator('.record-card')
    .filter({ has: page.getByRole('heading', { name: 'Mel', exact: true }) })
  await expect(trip.getByRole('link', { name: 'Abrir GPS' })).toHaveAttribute(
    'href',
    /maps\/search.*Rua%20Fict/,
  )
  for (const status of ['Aguardando saída', 'A caminho', 'Pet coletado', 'Pet no estabelecimento'])
    await trip.getByRole('button', { name: status, exact: true }).click()
  await trip.getByRole('button', { name: 'Ver atendimento' }).click()
  const detail = page.getByRole('dialog', { name: 'Mel' })
  await detail.getByRole('button', { name: 'Iniciar atendimento' }).click()
  await detail.getByRole('button', { name: 'Marcar como pronto' }).click()
  await detail.getByRole('button', { name: 'Fechar' }).click()
  await page.getByRole('button', { name: 'Entregas', exact: true }).click()
  await trip.getByRole('button', { name: 'Em rota', exact: true }).click()
  await trip.getByRole('button', { name: 'Entregue', exact: true }).click()
  await trip.getByRole('button', { name: 'Ver atendimento' }).click()
  await detail.getByRole('button', { name: 'Finalizar', exact: true }).click()
  await detail.getByRole('button', { name: 'Registrar pagamento', exact: true }).click()
  await detail.getByRole('button', { name: 'Salvar pagamento', exact: true }).click()
  await expect(detail.getByText(/Sem saldo pendente/)).toBeVisible()
  await page.goto('/#/pacotes')
  const pack = page
    .locator('.record-card')
    .filter({ has: page.getByRole('heading', { name: 'Mel', exact: true }) })
  await pack.getByRole('button', { name: 'Ver movimentações' }).click()
  await expect(page.getByRole('dialog').getByText('Consumo', { exact: true })).toHaveCount(1)
  await page.goto('/#/whatsapp?contato=5500900000001')
  await expect(page.getByRole('log').getByText('Mel: Entregue.')).toBeVisible()
  await expect(page.getByRole('log').getByText(/Pagamento de .*18,00 registrado/)).toBeVisible()
})
test('cria reserva manual e mantém dados depois de recarregar', async ({ page }) => {
  await page.clock.install({ time: freeze })
  await page.goto('/#/agenda')
  await page.getByLabel('Data da agenda').fill(target)
  await page
    .getByRole('button', { name: 'Novo atendimento', exact: true })
    .filter({ visible: true })
    .first()
    .click()
  const form = page.getByRole('dialog', { name: 'Novo atendimento' })
  await form.getByLabel('Pet e tutor').selectOption('p3')
  await form.getByRole('combobox', { name: 'Serviço', exact: true }).selectOption('banho')
  await form.getByRole('button', { name: '10:00', exact: true }).click()
  await form.getByRole('button', { name: 'Confirmar atendimento' }).click()
  await expect(page.getByRole('button', { name: 'Bob às 10:00, Confirmado' })).toBeVisible()
  await page.reload()
  await page.getByLabel('Data da agenda').fill(target)
  await expect(page.getByRole('button', { name: 'Bob às 10:00, Confirmado' })).toBeVisible()
})
test('instala o service worker e reabre a demonstração offline', async ({
  page,
  context,
  request,
}) => {
  await page.goto('/')
  const manifest = await request.get('/manifest.webmanifest')
  expect(manifest.ok()).toBeTruthy()
  expect(await manifest.json()).toMatchObject({
    name: 'PetFlow — Banho e Tosa',
    display: 'standalone',
  })
  expect((await request.get('/icon-512.png')).ok()).toBeTruthy()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBeTruthy()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Sem conexão' })).toBeVisible()
})
test('regras da semana e navegação no calendário', async ({ page }) => {
  test.skip(weekday(target) === 0, 'A data fixa precisa de um dia útil')
  await page.clock.install({ time: freeze })
  await page.goto('/#/agenda')
  await page.getByRole('button', { name: 'Semana', exact: true }).click()
  await expect(page.locator('.week-row')).toHaveCount(7)
  await page.getByRole('button', { name: 'Mês', exact: true }).click()
  await expect(page.locator('.month-cell')).toHaveCount(42)
  await page.getByRole('button', { name: 'Profissional', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Beatriz Lima' })).toBeVisible()
})
