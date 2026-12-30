"use client";

import React, { useState, useRef, useEffect, useCallback, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronDown, Check, ChevronLeft, ChevronRight, X } from 'lucide-react';

const emptySubscribe = () => () => {};
function useIsClient() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

interface DateRange {
  from: Date | null;
  to: Date | null;
  label: string;
}

interface DateRangeFilterProps {
  onFilterChange: (range: DateRange) => void;
  buttonClassName?: string;
  align?: "start" | "center" | "end";
  initialRange?: DateRange;
  isModal?: boolean;
  className?: string;
  iconClassName?: string;
  chevronClassName?: string;
  labelClassName?: string;
  title?: string;
}

// --- HELPER: CUSTOM CALENDAR (DATE ONLY) ---
const MiniCalendar = ({ value, onChange, label }: { value: Date | null, onChange: (d: Date) => void, label: string }) => {
  const [viewDate, setViewDate] = useState(value || new Date());
  const [prevVal, setPrevVal] = useState(value);

  if (value !== prevVal) {
    setPrevVal(value);
    if (value) {
      setViewDate(value);
    }
  }

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 11 }, (_, i) => currentYear - 5 + i);
  
  const shortMonths = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", 
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
  ];

  const getDaysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const getFirstDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();

  const handlePrevMonth = () => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1));
  const handleNextMonth = () => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1));

  const handleMonthSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setViewDate(new Date(viewDate.getFullYear(), parseInt(e.target.value), 1));
  };

  const handleYearSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setViewDate(new Date(parseInt(e.target.value), viewDate.getMonth(), 1));
  };

  const daysInMonth = getDaysInMonth(viewDate.getFullYear(), viewDate.getMonth());
  const startDay = getFirstDayOfMonth(viewDate.getFullYear(), viewDate.getMonth());

  const days = [];
  for (let i = 0; i < startDay; i++) days.push(null);
  for (let i = 1; i <= daysInMonth; i++) days.push(new Date(viewDate.getFullYear(), viewDate.getMonth(), i));

  const isSelected = (d: Date) => {
    return value && d.getDate() === value.getDate() && d.getMonth() === value.getMonth() && d.getFullYear() === value.getFullYear();
  };

  const isToday = (d: Date) => {
    const today = new Date();
    return d.getDate() === today.getDate() && d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear();
  };

  return (
    <div className="w-[195px] p-1.5 bg-white rounded-md border border-slate-100 shadow-2xs mx-auto">
        <div className="text-[8.5px] font-bold text-slate-500 uppercase mb-1 text-center tracking-wider">{label}</div>
        
        <div className="flex items-center justify-between mb-1 px-0.5">
            <button type="button" onClick={handlePrevMonth} className="p-0.5 hover:bg-slate-100 rounded text-slate-500 transition-colors">
              <ChevronLeft size={12}/>
            </button>
            
            <div className="flex items-center gap-0.5">
                <select 
                    value={viewDate.getMonth()} 
                    onChange={handleMonthSelect}
                    className="text-[10px] font-bold text-slate-700 bg-transparent cursor-pointer outline-none hover:text-teal-600 appearance-none text-center"
                    style={{ textAlignLast: 'center' }} 
                >
                    {shortMonths.map((m, i) => <option key={m} value={i}>{m}</option>)}
                </select>

                <select 
                    value={viewDate.getFullYear()} 
                    onChange={handleYearSelect}
                    className="text-[10px] font-bold text-slate-700 bg-transparent cursor-pointer outline-none hover:text-teal-600 appearance-none"
                >
                    {years.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
            </div>

            <button type="button" onClick={handleNextMonth} className="p-0.5 hover:bg-slate-100 rounded text-slate-500 transition-colors">
              <ChevronRight size={12}/>
            </button>
        </div>

        <div className="grid grid-cols-7 mb-0.5">
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
              <div key={d} className="text-[8px] text-center text-slate-400 font-semibold">{d}</div>
            ))}
        </div>

        <div className="grid grid-cols-7 gap-0.5">
            {days.map((d, idx) => (
                <div key={idx} className="h-5 flex items-center justify-center">
                    {d ? (
                        <button
                            type="button"
                            onClick={() => onChange(d)}
                            className={`w-5 h-5 rounded-full text-[9.5px] font-medium transition-all ${
                                isSelected(d) ? 'bg-teal-600 text-white font-bold shadow-2xs' : isToday(d) ? 'text-teal-600 font-bold bg-teal-50' : 'text-slate-600 hover:bg-slate-100'
                            }`}
                        >
                            {d.getDate()}
                        </button>
                    ) : <div />}
                </div>
            ))}
        </div>
    </div>
  );
};

// --- MAIN FILTER COMPONENT ---
export default function DateRangeFilter({ 
  onFilterChange, 
  buttonClassName, 
  align = "end", 
  initialRange, 
  isModal = false,
  className,
  iconClassName,
  chevronClassName,
  labelClassName,
  title,
}: DateRangeFilterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const presets = ['All Time', 'Today', 'Yesterday', 'Last 7 Days', 'Month to Date', 'Last Month', 'Year to Date', 'Last Year', 'Specific Date', 'Date Range'];

  const [activePreset, setActivePreset] = useState(() => {
    if (initialRange && initialRange.label) {
      if (presets.includes(initialRange.label)) return initialRange.label;
      return initialRange.from?.getTime() === initialRange.to?.getTime() ? 'Specific Date' : 'Date Range';
    }
    return 'All Time';
  });
  const [displayLabel, setDisplayLabel] = useState(() => initialRange?.label || 'All Time'); 
  
  const [tempFrom, setTempFrom] = useState<Date | null>(() => (initialRange ? initialRange.from : new Date()));
  const [tempTo, setTempTo] = useState<Date | null>(() => (initialRange ? initialRange.to : new Date()));
  const [prevInitialRange, setPrevInitialRange] = useState(initialRange);

  if (initialRange !== prevInitialRange) {
    setPrevInitialRange(initialRange);
    if (initialRange && initialRange.label) {
      setDisplayLabel(initialRange.label);
      setTempFrom(initialRange.from);
      setTempTo(initialRange.to);
      if (presets.includes(initialRange.label)) {
        setActivePreset(initialRange.label);
      } else {
        setActivePreset(initialRange.from?.getTime() === initialRange.to?.getTime() ? 'Specific Date' : 'Date Range');
      }
    }
  }

  const isClient = useIsClient();
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  const getPopupCoords = useCallback(() => {
    if (!buttonRef.current) return { top: 0, left: 0 };
    const rect = buttonRef.current.getBoundingClientRect();
    const popupEl = popupRef.current;
    const popupWidth = popupEl ? popupEl.offsetWidth : 480;
    const popupHeight = popupEl ? popupEl.offsetHeight : 340;

    // Detect sidebar boundary if present so the popup never opens or extends over the sidemenu bar
    let sidebarRight = 0;
    if (typeof document !== 'undefined') {
      const sidebarEl = document.querySelector('aside') || document.querySelector('[data-sidebar]');
      if (sidebarEl) {
        const sRect = sidebarEl.getBoundingClientRect();
        if (sRect.width > 0 && sRect.right > 0) {
          sidebarRight = sRect.right;
        }
      }
    }

    // minLeft should stay strictly within the main page body (to the right of the sidebar)
    const minBodyLeft = sidebarRight > 0 ? sidebarRight + 8 : 8;
    const padding = 8;
    const maxLeft = Math.max(minBodyLeft, window.innerWidth - popupWidth - padding);

    let top = rect.bottom + 6;
    if (top + popupHeight > window.innerHeight - 8 && rect.top - popupHeight - 6 > 8) {
      top = Math.max(8, rect.top - popupHeight - 6);
    }

    let left = rect.left;
    if (align === 'end') {
      left = rect.right - popupWidth;
    } else if (align === 'center') {
      left = rect.left + rect.width / 2 - popupWidth / 2;
    }

    // Clamp left strictly between minBodyLeft and maxLeft so it never enters the sidemenu bar
    left = Math.max(minBodyLeft, Math.min(left, maxLeft));

    return { top, left };
  }, [align]);

  const updateCoords = useCallback(() => {
    setCoords(getPopupCoords());
  }, [getPopupCoords]);

  const toggleOpen = () => {
    if (!isOpen) {
      setCoords(getPopupCoords());
    }
    setIsOpen(!isOpen);
  };

  useEffect(() => {
    if (isOpen) {
      const handleReposition = () => updateCoords();
      window.addEventListener('resize', handleReposition);
      window.addEventListener('scroll', handleReposition, true);
      const raf = requestAnimationFrame(handleReposition);
      return () => {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', handleReposition);
        window.removeEventListener('scroll', handleReposition, true);
      };
    }
  }, [isOpen, updateCoords]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handlePresetClick = (preset: string) => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    let from: Date | null = null;
    let to: Date | null = null;

    if (preset === 'Specific Date' || preset === 'Date Range') {
        setActivePreset(preset);
        if (!tempFrom) setTempFrom(today);
        if (!tempTo) setTempTo(today);
        return;
    }

    switch (preset) {
      case 'All Time': from = null; to = null; break;
      case 'Today': from = today; to = today; break;
      case 'Yesterday':
        const yest = new Date(today); yest.setDate(today.getDate() - 1);
        from = yest; to = yest; break;
      case 'Last 7 Days':
        const last7 = new Date(today); last7.setDate(today.getDate() - 6);
        from = last7; to = today; break;
      case 'Month to Date':
        from = new Date(today.getFullYear(), today.getMonth(), 1); to = today; break;
      case 'Last Month':
        from = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        to = new Date(today.getFullYear(), today.getMonth(), 0); break;
      case 'Year to Date':
        from = new Date(today.getFullYear(), 0, 1); to = today; break;
      case 'Last Year':
        from = new Date(today.getFullYear() - 1, 0, 1);
        to = new Date(today.getFullYear() - 1, 11, 31); break;
    }

    setActivePreset(preset);
    setDisplayLabel(preset); 
    onFilterChange({ from, to, label: preset });
    setIsOpen(false);
  };

  const applyCustomRange = () => {
    if (!tempFrom) return;
    const rawTo = tempTo || tempFrom;
    let from = tempFrom;
    let to = activePreset === 'Specific Date' ? tempFrom : rawTo;
    
    // Ensure chronological order
    if (activePreset === 'Date Range' && from > to) {
      const swap = from;
      from = to;
      to = swap;
    }

    const format = (d: Date | null) => d ? d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    const label = activePreset === 'Specific Date' ? format(from) : `${format(from)} - ${format(to)}`;

    setActivePreset(activePreset); 
    setDisplayLabel(label); 
    onFilterChange({ from, to, label });
    setIsOpen(false);
  };

  const finalButtonClass = buttonClassName || "flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-200 rounded-md shadow-sm hover:bg-slate-50 transition-all h-8 group min-w-[140px]";

  return (
    <div className={`relative ${className || "w-full md:w-auto"}`} ref={containerRef}>
      
      <button ref={buttonRef} type="button" onClick={toggleOpen} className={finalButtonClass} title={title}>
        <div className="flex items-center gap-1.5 w-full truncate">
            <CalendarIcon size={12} className={`${iconClassName || "text-teal-600"} shrink-0`}/>
            <span className={`whitespace-nowrap overflow-hidden text-ellipsis text-left flex-1 mt-[0.5px] ${labelClassName || "text-[10px] font-bold text-slate-700"}`}>
                {displayLabel}
            </span>
        </div>
        <ChevronDown size={12} className={`${chevronClassName || "text-slate-400"} shrink-0 ml-0.5`}/>
      </button>

      {isClient && isOpen && createPortal(
        isModal ? (
          <div 
            className="fixed inset-0 z-[99999] bg-slate-900/40 backdrop-blur-2xs flex items-center justify-center p-2 sm:p-3 animate-in fade-in duration-100"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsOpen(false);
            }}
          >
            <div 
              className="bg-white rounded-lg shadow-2xl border border-slate-300 ring-1 ring-slate-900/10 z-[100000] flex flex-col overflow-hidden animate-in zoom-in-95 duration-100 max-h-[92vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="bg-slate-900 text-white px-2.5 py-1.5 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-1.5">
                  <div className="p-0.5 rounded bg-teal-500/20 text-teal-400">
                    <CalendarIcon size={12} />
                  </div>
                  <div>
                    <h3 className="text-[10.5px] font-bold text-white leading-tight">
                      Date Range Filter
                    </h3>
                    <p className="text-[8px] text-slate-300 leading-tight">
                      Select preset or custom date range
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="text-slate-400 hover:text-white p-0.5 rounded hover:bg-slate-800 transition-colors"
                  title="Close"
                >
                  <X size={12} />
                </button>
              </div>

              {/* Modal Content */}
              <div className="flex flex-col md:flex-row">
                <div className="w-full md:w-32 bg-slate-50/70 border-b md:border-b-0 md:border-r border-slate-100 py-1 shrink-0 flex flex-row md:flex-col overflow-x-auto md:overflow-visible no-scrollbar">
                  {presets.map(preset => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handlePresetClick(preset)}
                      className={`w-auto md:w-full text-left px-2.5 py-1 text-[9.5px] font-medium flex items-center justify-between transition-colors shrink-0 whitespace-nowrap ${
                          activePreset === preset 
                          ? 'bg-white text-teal-600 border-b-2 md:border-b-0 md:border-l-2 border-teal-600 shadow-2xs font-bold' 
                          : 'text-slate-600 hover:bg-slate-100 border-b-2 md:border-b-0 md:border-l-2 border-transparent'
                      }`}
                    >
                      {preset}
                      <span className="hidden md:inline ml-1">{activePreset === preset && <Check size={10}/>}</span>
                    </button>
                  ))}
                </div>
                
                <div className="p-2.5 bg-white min-h-[200px] flex flex-col justify-between">
                  <div className="flex flex-col md:flex-row gap-2.5 items-center md:items-start">
                      {activePreset === 'Specific Date' && <MiniCalendar label="Select Date" value={tempFrom} onChange={setTempFrom} />}

                      {activePreset === 'Date Range' && (
                          <>
                              <MiniCalendar label="From Date" value={tempFrom} onChange={setTempFrom} />
                              <div className="w-full h-[1px] md:w-[1px] md:h-auto bg-slate-100 self-stretch"></div>
                              <MiniCalendar label="To Date" value={tempTo} onChange={setTempTo} />
                          </>
                      )}

                      {!['Specific Date', 'Date Range'].includes(activePreset) && (
                          <div className="w-full md:w-[195px] flex flex-col items-center justify-center text-slate-300 gap-1.5 h-24 md:h-[160px]">
                              <CalendarIcon size={22} strokeWidth={1.5} />
                              <p className="text-[9.5px] font-medium text-slate-400">Select &quot;Custom&quot; options to view calendar</p>
                          </div>
                      )}
                  </div>

                  <div className="flex justify-end pt-2 border-t border-slate-100 mt-2 gap-1.5">
                      <button type="button" onClick={() => setIsOpen(false)} className="px-2 py-0.5 text-[9.5px] font-bold text-slate-500 hover:bg-slate-100 rounded transition-colors">Cancel</button>
                      {['Specific Date', 'Date Range'].includes(activePreset) && (
                        <button type="button" onClick={applyCustomRange} className="px-3 py-0.5 bg-teal-600 text-white text-[9.5px] font-bold rounded shadow-2xs hover:bg-teal-700 transition-colors">Apply Filter</button>
                      )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Transparent backdrop overlay */}
            <div 
              className="fixed inset-0 z-[99998] bg-transparent"
              onClick={() => setIsOpen(false)}
            />
            {/* Floating popover positioned over header and everything */}
            <div 
              ref={popupRef}
              style={{
                position: "fixed",
                top: coords.top,
                left: coords.left,
                maxWidth: `calc(100vw - ${coords.left + 8}px)`,
                zIndex: 99999,
              }}
              className="bg-white rounded-lg shadow-2xl border border-slate-300 flex flex-col md:flex-row overflow-hidden animate-in fade-in zoom-in-95 duration-100 ring-1 ring-black/10 max-h-[85vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-full md:w-32 bg-slate-50/70 border-b md:border-b-0 md:border-r border-slate-100 py-1 shrink-0 flex flex-row md:flex-col overflow-x-auto md:overflow-visible no-scrollbar">
                {presets.map(preset => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handlePresetClick(preset)}
                    className={`w-auto md:w-full text-left px-2.5 py-1 text-[9.5px] font-medium flex items-center justify-between transition-colors shrink-0 whitespace-nowrap ${
                        activePreset === preset 
                        ? 'bg-white text-teal-600 border-b-2 md:border-b-0 md:border-l-2 border-teal-600 shadow-2xs font-bold' 
                        : 'text-slate-600 hover:bg-slate-100 border-b-2 md:border-b-0 md:border-l-2 border-transparent'
                    }`}
                  >
                    {preset}
                    <span className="hidden md:inline ml-1">{activePreset === preset && <Check size={10}/>}</span>
                  </button>
                ))}
              </div>
              
              <div className="p-2.5 bg-white min-h-[200px] flex flex-col justify-between">
                <div className="flex flex-col md:flex-row gap-2.5 items-center md:items-start">
                    {activePreset === 'Specific Date' && <MiniCalendar label="Select Date" value={tempFrom} onChange={setTempFrom} />}

                    {activePreset === 'Date Range' && (
                        <>
                            <MiniCalendar label="From Date" value={tempFrom} onChange={setTempFrom} />
                            <div className="w-full h-[1px] md:w-[1px] md:h-auto bg-slate-100 self-stretch"></div>
                            <MiniCalendar label="To Date" value={tempTo} onChange={setTempTo} />
                        </>
                    )}

                    {!['Specific Date', 'Date Range'].includes(activePreset) && (
                        <div className="w-full md:w-[195px] flex flex-col items-center justify-center text-slate-300 gap-1.5 h-24 md:h-[160px]">
                            <CalendarIcon size={22} strokeWidth={1.5} />
                            <p className="text-[9.5px] font-medium text-slate-400">Select &quot;Custom&quot; options to view calendar</p>
                        </div>
                    )}
                </div>

                {['Specific Date', 'Date Range'].includes(activePreset) && (
                    <div className="flex justify-end pt-2 border-t border-slate-100 mt-2 gap-1.5">
                        <button type="button" onClick={() => setIsOpen(false)} className="px-2 py-0.5 text-[9.5px] font-bold text-slate-500 hover:bg-slate-100 rounded transition-colors">Cancel</button>
                        <button type="button" onClick={applyCustomRange} className="px-3 py-0.5 bg-teal-600 text-white text-[9.5px] font-bold rounded shadow-2xs hover:bg-teal-700 transition-colors">Apply Filter</button>
                    </div>
                )}
              </div>
            </div>
          </>
        ),
        document.body
      )}
    </div>
  );
}