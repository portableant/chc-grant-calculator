// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { Header } from './components/Header';
import { Step1Asset } from './components/Step1Asset';
import { Step2Intervention } from './components/Step2Intervention';
import { Step3Costs } from './components/Step3Costs';
import { Step4Report } from './components/Step4Report';
import { Tooltip } from './components/Tooltip';
import { NumberInput } from './components/NumberInput';
import { calculateScba, type ScbaInput } from './engine/scbaEngine';

// Mock lazy-loaded HeritageAssetMap in jsdom (WebGL not available in jsdom)
vi.mock('./components/HeritageAssetMap', () => ({
  HeritageAssetMap: () => (
    <div role="region" aria-label="Interactive heritage context map">
      Map placeholder
    </div>
  ),
}));

const SAMPLE_INPUT: ScbaInput = {
  assetName: "St Mary's Parish Church",
  postcode: 'YO1 7EP',
  nhleNumber: '1257242',
  primaryArchetypeId: 'place-of-worship',
  secondaryArchetypeId: null,
  listingStatus: 'Grade I',
  onHeritageAtRiskRegister: true,
  interventionTypeId: 'major-restoration',
  currentAnnualVisits: 8_000,
  projectedAnnualVisits: 16_000,
  preventsClosure: false,
  activeRegularParticipants: 35,
  catchmentPresetId: 'town-district',
  catchmentHouseholds: 28_000,
  capexGbp: 650_000,
  annualOpexGbp: 6_000,
  volunteerHoursGeneral: 150,
  volunteerHoursSkilled: 75,
  volunteerHoursProfessional: 15,
  appraisalPeriodYears: 30,
};

const SAMPLE_OUTPUT = calculateScba(SAMPLE_INPUT);

async function expectNoAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      // jsdom does not compute CSS layout colors
      'color-contrast': { enabled: false },
    },
  });
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.description} [${v.nodes.map((n) => n.target).join(', ')}]`,
  );
  expect(summary).toEqual([]);
}

describe('WCAG 2.2 AA & WAI-ARIA automated accessibility audit', () => {
  afterEach(() => {
    cleanup();
  });

  it('Header passes axe-core with zero violations', async () => {
    const { container } = render(
      <Header
        currentStep={1}
        onStepSelect={() => {}}
        onStartTour={() => {}}
        output={SAMPLE_OUTPUT}
      />,
    );
    await expectNoAxeViolations(container);
  });

  it('Step 1 (Heritage Asset + NHLE Combobox) passes axe-core with zero violations', async () => {
    const { container } = render(<Step1Asset input={SAMPLE_INPUT} onChange={() => {}} />);
    await expectNoAxeViolations(container);

    const locateBtn = screen.getByRole('button', { name: /locate postcode on map/i });
    expect(locateBtn.getAttribute('title')).toBeNull();
  });

  it('Step 2 (Intervention & Reach) passes axe-core with zero violations', async () => {
    const { container } = render(
      <Step2Intervention
        input={SAMPLE_INPUT}
        onChange={() => {}}
        reachConfirmed={true}
        onReachConfirmedChange={() => {}}
      />,
    );
    await expectNoAxeViolations(container);
  });

  it('Step 3 (Costs & Timeframe) passes axe-core with zero violations', async () => {
    const { container } = render(
      <Step3Costs input={SAMPLE_INPUT} output={SAMPLE_OUTPUT} onChange={() => {}} />,
    );
    await expectNoAxeViolations(container);
  });

  it('Step 4 (Report & WAI-ARIA Funder Tabs) passes axe-core and supports arrow-key navigation', async () => {
    const { container } = render(
      <Step4Report
        input={SAMPLE_INPUT}
        output={SAMPLE_OUTPUT}
        pinnedBaseline={null}
        onPinBaseline={() => {}}
      />,
    );
    await expectNoAxeViolations(container);

    const nlhfTab = screen.getByRole('tab', { name: 'NLHF' });
    const ukspfTab = screen.getByRole('tab', { name: /UKSPF/i });
    expect(nlhfTab.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(nlhfTab.parentElement!, { key: 'ArrowRight' });
    expect(ukspfTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel')).toBeTruthy();
  });

  it('Tooltip follows WAI-ARIA pattern: opens on focus/hover, links aria-describedby, dismisses on Escape without moving focus', () => {
    render(
      <Tooltip content="Helpful tooltip description">
        <button type="button">Trigger</button>
      </Tooltip>,
    );

    const trigger = screen.getByRole('button', { name: 'Trigger' });
    trigger.focus();
    fireEvent.focus(trigger);

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.textContent).toBe('Helpful tooltip description');
    expect(trigger.getAttribute('aria-describedby')).toBe(tooltip.id);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('NumberInput allows clearing without snapping to 0 and strips leading zeros on typing', () => {
    const onValueChange = vi.fn();
    const { rerender } = render(
      <NumberInput id="test-num" value={500} onValueChange={onValueChange} />,
    );

    const input = screen.getByRole('spinbutton') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    expect(onValueChange).toHaveBeenLastCalledWith(0);

    rerender(<NumberInput id="test-num" value={0} onValueChange={onValueChange} />);
    fireEvent.change(input, { target: { value: '0250' } });
    expect(input.value).toBe('250');
    expect(onValueChange).toHaveBeenLastCalledWith(250);

    rerender(<NumberInput id="test-num" value={250} onValueChange={onValueChange} />);
    fireEvent.change(input, { target: { value: '' } });
    rerender(<NumberInput id="test-num" value={0} onValueChange={onValueChange} />);
    fireEvent.blur(input);
    expect(input.value).toBe('0');
  });
});
