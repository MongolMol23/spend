import { Toast } from '../../ui/Toast'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ledgerToday } from '../../data/calendar'
import { toMinorUnits } from '../../data/money'
import type { Label } from '../../i18n/locales'
import { useFormats } from '../../i18n/useFormats'
import { Amount } from '../../ui/Amount'
import { DateField } from '../../ui/DateField'
import { MonthPicker } from '../../ui/MonthPicker'
import { monthlyInstallmentSchedule, planInput, scheduleLimit, type Due, type InstallmentChange, type Plan } from './api'

export function PlanForm({ plan, dues, busy, error, save, cancel }: {
  plan?: Plan
  dues?: Due[]
  busy: boolean
  error?: Label
  save: (change: InstallmentChange) => Promise<boolean>
  cancel: () => void
}) {
  const { t, i18n } = useTranslation()
  const { date } = useFormats()
  const currentMonth = ledgerToday().slice(0, 7)
  const name = useRef<HTMLInputElement>(null)
  const [total, setTotal] = useState(() => plan ? (plan.total_minor / 100).toFixed(2) : '')
  const [startMonth, setStartMonth] = useState(currentMonth)
  const [endMonth, setEndMonth] = useState(currentMonth)
  const [rows, setRows] = useState(() => (dues ?? [undefined]).map((due, key) => ({
    key, date: due?.due_on ?? ledgerToday(), amount: due ? (due.amount_minor / 100).toFixed(2) : '',
  })))
  const next = useRef(rows.length)
  const [invalid, setInvalid] = useState(false)
  const locked = dues?.some(due => due.paid_minor > 0)
  const monthlySchedule = plan ? [] : monthlyInstallmentSchedule(toMinorUnits(total) ?? 0, startMonth, endMonth)
  const firstDue = monthlySchedule[0]
  const lastDue = monthlySchedule.at(-1)
  const message = invalid ? (plan ? 'installmentInvalidSchedule' : 'installmentInvalidMonthly') : error
  useEffect(() => { if (plan) name.current?.focus() }, [plan])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const dates = values.getAll('dueOn')
    const schedule = plan ? values.getAll('amount').map((amount, index) => ({
      amount_minor: toMinorUnits(String(amount)), due_on: dates[index],
    })) : monthlySchedule
    const result = planInput.safeParse({ name: values.get('name'), total: values.get('total'), schedule })
    setInvalid(!result.success)
    if (!result.success) return
    if (await save({ kind: 'save', plan, input: result.data }) && !plan) {
      form.reset()
      setTotal('')
      setStartMonth(currentMonth)
      setEndMonth(currentMonth)
    }
  }

  return <section className="panel savings-entry installment-entry">
    <h2 id="installment-form-title">{t(plan ? 'installmentEdit' : 'installmentAdd')}</h2>
    <form onSubmit={submit} noValidate onChange={() => setInvalid(false)}>
      <fieldset className="debt-form" disabled={busy} aria-labelledby="installment-form-title">
        <label>{t('installmentName')}<input ref={name} name="name" defaultValue={plan?.name} dir="auto" required maxLength={120} /></label>
        <label>{t('installmentTotal')}<input name="total" value={total} onChange={event => setTotal(event.target.value)}
          inputMode="decimal" dir="ltr" required readOnly={locked} /></label>
        {plan ? <fieldset className="installment-schedule">
          <legend>{t('installmentSchedule')}</legend>
          <p className="muted">{t(locked ? 'installmentLocked' : 'installmentScheduleHint')}</p>
          {rows.map((row, index) => <div className="installment-schedule-row" key={row.key}>
            <div className="debt-pair">
              <DateField label={t('installmentDueDate')} name="dueOn" defaultValue={row.date} readOnly={locked} onChange={() => setInvalid(false)} />
              <label>{t('installmentAmount')}<input name="amount" inputMode="decimal" dir="ltr"
                defaultValue={row.amount} required readOnly={locked} /></label>
            </div>
            {!locked && rows.length > 1 && <button type="button" className="secondary"
              aria-label={t('installmentRemoveNumber', { number: index + 1 })}
              onClick={() => { setRows(rows.filter(value => value.key !== row.key)); setInvalid(false) }}>{t('installmentRemoveDue')}</button>}
          </div>)}
          {!locked && rows.length < scheduleLimit && <button type="button" className="secondary"
            onClick={() => setRows([...rows, { key: next.current++, date: '', amount: '' }])}>{t('installmentAddDue')}</button>}
        </fieldset> : <>
          <div className="installment-months">
            <MonthPicker label={t('installmentStartMonth')} value={startMonth}
              onChange={month => { setStartMonth(month); setInvalid(false) }} />
            <MonthPicker label={t('installmentEndMonth')} value={endMonth}
              onChange={month => { setEndMonth(month); setInvalid(false) }} />
          </div>
          <small className="muted">{t('installmentMonthEndHint')}</small>
          {firstDue && lastDue && <div className="installment-preview">
            <dl className="installment-preview-totals">
              <div>
                <dt>{t('installmentCount')}</dt>
                <dd>{monthlySchedule.length.toLocaleString(i18n.language === 'ar' ? 'ar-EG' : 'en-EG')}</dd>
              </div>
              <div>
                <dt>{t('installmentMonthlyAmount')}</dt>
                <dd>
                  <Amount value={firstDue.amount_minor / 100} />
                  {firstDue.amount_minor !== lastDue.amount_minor && <> – <Amount value={lastDue.amount_minor / 100} /></>}
                </dd>
              </div>
            </dl>
            <details>
              <summary>{t('installmentSchedule')}</summary>
              <ol className="installment-preview-list">
                {monthlySchedule.map(due => <li key={due.due_on}>
                  <time dateTime={due.due_on}>{date.format(new Date(due.due_on))}</time>
                  <Amount value={due.amount_minor / 100} />
                </li>)}
              </ol>
            </details>
          </div>}
        </>}
        {message && <Toast message={t(message)} />}
        <div className="debt-actions">
          <button type="submit" className="primary" aria-busy={busy}>{t('installmentSave')}</button>
          {plan && <button type="button" className="secondary" onClick={cancel}>{t('cancelPurchase')}</button>}
        </div>
      </fieldset>
    </form>
  </section>
}
