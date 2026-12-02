import { describe, expect, it } from 'vitest'
import { monthlyInstallmentSchedule, scheduleLimit } from './api'

describe('monthly installment schedules', () => {
  it('includes both months and divides the exact total across a year boundary and leap February', () => {
    expect(monthlyInstallmentSchedule(10001, '2027-12', '2028-02')).toEqual([
      { due_on: '2027-12-31', amount_minor: 3333 },
      { due_on: '2028-01-31', amount_minor: 3334 },
      { due_on: '2028-02-29', amount_minor: 3334 },
    ])
  })

  it('creates a single installment when both months are the same', () => {
    expect(monthlyInstallmentSchedule(5099, '2027-02', '2027-02')).toEqual([
      { due_on: '2027-02-28', amount_minor: 5099 },
    ])
  })

  it('respects the schedule limit and rejects reversed dates and zero-amount installments', () => {
    expect(monthlyInstallmentSchedule(12000, '2027-01', '2036-12')).toHaveLength(scheduleLimit)
    expect(monthlyInstallmentSchedule(12000, '2027-01', '2037-01')).toEqual([])
    expect(monthlyInstallmentSchedule(100, '2027-02', '2027-01')).toEqual([])
    expect(monthlyInstallmentSchedule(1, '2027-01', '2027-02')).toEqual([])
  })
})
