import React, { useRef } from 'react';

export interface TabDefinition {
  id: string;
  label: string;
}

interface TabBarProps {
  tabs: TabDefinition[];
  activeTab: string;
  onChange: (id: string) => void;
}

/**
 * Category tabs for the popup. Roving tabindex: only the selected tab is in the
 * tab order, arrow keys move between tabs, so the whole bar is one Tab stop.
 */
const TabBar: React.FC<TabBarProps> = ({ tabs, activeTab, onChange }) => {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  const moveTo = (index: number) => {
    const wrapped = (index + tabs.length) % tabs.length;
    onChange(tabs[wrapped].id);
    buttons.current[wrapped]?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveTo(index + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveTo(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveTo(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveTo(tabs.length - 1);
    }
  };

  return (
    <div className="tab-bar" role="tablist" aria-label="Popup sections">
      {tabs.map((tab, index) => {
        const selected = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            ref={(element) => { buttons.current[index] = element; }}
            id={`tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            className="tab-button"
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
};

export default TabBar;
