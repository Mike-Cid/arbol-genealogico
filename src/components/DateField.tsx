'use client';

import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { MONTHS, formatDate, fromInputDate, isPartialDate, toInputDate } from '@/lib/dates';

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const FIRST_YEAR = 1000;

interface Props {
  name: string;
  label: string;
  /** As it is stored: "1921-03-14", or only the year when nothing else is known. */
  initial: string;
}

/** A date typed as day/month/year or picked from a calendar. */
export function DateField({ name, label, initial }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(toInputDate(initial));
  const [isOpen, setIsOpen] = useState(false);
  const date = fromInputDate(text);
  const isValid = date === '' || isPartialDate(date);

  useEffect(() => {
    inputRef.current!.setCustomValidity(isValid ? '' : 'Escribe la fecha como día/mes/año, por ejemplo 14/03/1921.');
  }, [isValid]);

  return (
    <>
      <div className="date-field">
        <label>
          {label}
          <input
            ref={inputRef}
            name={name}
            value={text}
            placeholder="dd/mm/aaaa"
            inputMode="numeric"
            autoComplete="off"
            onChange={(event) => setText(event.target.value)}
            onBlur={() => isValid && setText(toInputDate(date))}
          />
        </label>
        <button
          type="button"
          className="icon-button"
          aria-label={`Calendario de ${label.toLowerCase()}`}
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
        >
          <CalendarDays />
        </button>
      </div>
      {isOpen && (
        <Calendar
          label={label}
          selected={isValid ? date : ''}
          onPick={(picked) => {
            setText(toInputDate(picked));
            setIsOpen(false);
          }}
        />
      )}
    </>
  );
}

interface CalendarProps {
  label: string;
  selected: string;
  onPick: (date: string) => void;
}

function Calendar({ label, selected, onPick }: CalendarProps) {
  const today = new Date();
  const [selectedYear, selectedMonth] = selected.split('-').map(Number);
  const [year, setYear] = useState(selectedYear || today.getFullYear());
  const [month, setMonth] = useState(selectedYear ? (selectedMonth || 1) - 1 : today.getMonth());

  const firstDay = new Date(Date.UTC(year, month, 1));
  const blanks = (firstDay.getUTCDay() + 6) % 7; // Weeks start on Monday.
  const dayCount = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  function moveMonth(step: number) {
    const moved = new Date(Date.UTC(year, month + step, 1));
    setYear(moved.getUTCFullYear());
    setMonth(moved.getUTCMonth());
  }

  return (
    <div className="calendar" role="group" aria-label={`Calendario de ${label.toLowerCase()}`}>
      <div className="calendar-header">
        <button type="button" className="icon-button" aria-label="Mes anterior" onClick={() => moveMonth(-1)}><ChevronLeft /></button>
        <select aria-label="Mes" value={month} onChange={(event) => setMonth(Number(event.target.value))}>
          {MONTHS.map((monthName, index) => <option key={monthName} value={index}>{monthName}</option>)}
        </select>
        <input
          aria-label="Año"
          inputMode="numeric"
          maxLength={4}
          value={year || ''}
          onChange={(event) => setYear(Number(event.target.value.replace(/\D/g, '')))}
          onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
        />
        <button type="button" className="icon-button" aria-label="Mes siguiente" onClick={() => moveMonth(1)}><ChevronRight /></button>
      </div>
      <div className="calendar-days">
        {WEEKDAYS.map((weekday) => <span key={weekday} aria-hidden>{weekday}</span>)}
        {Array.from({ length: dayCount }, (_, index) => {
          const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`;
          return (
            <button
              key={index}
              type="button"
              aria-label={formatDate(date)}
              aria-pressed={date === selected}
              disabled={year < FIRST_YEAR}
              style={index === 0 ? { gridColumnStart: blanks + 1 } : undefined}
              onClick={() => onPick(date)}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
