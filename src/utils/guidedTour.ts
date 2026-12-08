import { driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';

type WizardStep = 1 | 2 | 3 | 4;

/**
 * Waits for React to commit a wizard step change and render the target selector.
 */
function navigateAndMove(
  targetStep: WizardStep,
  setStep: (step: WizardStep) => void,
  move: () => void,
) {
  setStep(targetStep);
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      move();
    });
  });
}

/**
 * Launches an interactive Driver.js tour walking through all 4 steps of the
 * CHC Grant-Bid SCBA Calculator, NHLE lookup, Historic England map, ONS/IMD
 * enrichment, and Green Book reporting.
 */
export function startGuidedTour(setStep: (step: WizardStep) => void): void {
  setStep(1);

  const driverObj = driver({
    showProgress: true,
    animate: true,
    allowClose: true,
    overlayOpacity: 0.55,
    stagePadding: 8,
    stageRadius: 10,
    nextBtnText: 'Next →',
    prevBtnText: '← Back',
    doneBtnText: 'Finish Tour',
    steps: [] as DriveStep[],
  });

  const steps: DriveStep[] = [
    {
      popover: {
        title: 'Welcome to the CHC Grant-Bid SCBA Calculator',
        description:
          'This 100% browser-based tool helps heritage organisations build HM Treasury Green Book & DCMS Culture and Heritage Capital (CHC) Social Cost-Benefit Analyses for UK grant bids (NLHF, UKSPF, AHF).',
        align: 'center',
      },
    },
    {
      element: '[data-tour="bcr-pill"]',
      popover: {
        title: 'Live Central BCR & NPSV Preview',
        description:
          'As you update inputs across the 4 steps, your Central Benefit-Cost Ratio (BCR) and Net Present Social Value (NPSV) recalculate in real time using the 3.5% Green Book social discount rate.',
        side: 'bottom',
        align: 'end',
      },
    },
    {
      element: '#nhleSearch',
      popover: {
        title: 'Step 1: Look up from NHLE',
        description:
          'Search the National Heritage List for England by official asset name, List Entry number, or OS Grid Reference — or locate any UK postcode to jump straight to your site.',
        side: 'bottom',
        align: 'start',
      },
    },
    {
      element: '[data-tour="heritage-map"]',
      popover: {
        title: 'Interactive Historic England Map & GeoJSON',
        description:
          'Plots your asset alongside live Historic England ArcGIS layers (Grade I/II*/II Listed Buildings, Scheduled Monuments, Parks & Gardens, Conservation Areas, and Heritage at Risk 2026). Click any property to switch assets, or download a QGIS-ready GeoJSON bundle.',
        side: 'top',
        align: 'center',
      },
    },
    {
      element: '[data-tour="archetypes"]',
      popover: {
        title: 'CHC Valuation Archetypes & Double-Counting Guardrail',
        description:
          'Select the primary DCMS/Historic England valuation proxy study (auto-suggested from NHLE where recognised and uprated to 2026 prices via GDP deflators). Optional secondary functions are strictly capped at 0.25×.',
        side: 'top',
        align: 'start',
        onNextClick: () => navigateAndMove(2, setStep, () => driverObj.moveNext()),
      },
    },
    {
      element: '[data-tour="intervention"]',
      popover: {
        title: 'Step 2: Marginal Impact, WELLBY & ONS Catchment',
        description:
          'Choose the intervention type to set the Marginal Factor (α = 0.15–0.85), enter net additional visits and regular volunteers (WELLBY), and ground your non-use catchment using live ONS Census 2021 district households & English IMD deprivation data.',
        side: 'bottom',
        align: 'start',
        onPrevClick: () => navigateAndMove(1, setStep, () => driverObj.movePrevious()),
        onNextClick: () => navigateAndMove(3, setStep, () => driverObj.moveNext()),
      },
    },
    {
      element: '[data-tour="step3-costs"]',
      popover: {
        title: 'Step 3: Project Costs, Volunteers & Appraisal Window',
        description:
          'Enter capital (CapEx) and ongoing running costs (OpEx), plus delivery volunteer hours (valued at standard NLHF daily rates). Green Book optimism bias (+20% Low, +10% Central, 0% High) is applied automatically over 10 or 30 years.',
        side: 'bottom',
        align: 'start',
        onPrevClick: () => navigateAndMove(2, setStep, () => driverObj.movePrevious()),
        onNextClick: () => navigateAndMove(4, setStep, () => driverObj.moveNext()),
      },
    },
    {
      element: '[data-tour="report-actions"]',
      popover: {
        title: 'Step 4: Funder-Ready Reports & Option Comparison',
        description:
          'Switch between NLHF, UKSPF, and AHF executive narratives enriched with spatial & IMD evidence, pin a baseline scenario for Green Book option comparison, and export to Print/PDF (with map snapshot) or Markdown.',
        side: 'bottom',
        align: 'end',
        onPrevClick: () => navigateAndMove(3, setStep, () => driverObj.movePrevious()),
      },
    },
    {
      element: '[data-tour="guide-link"]',
      popover: {
        title: 'Full Guide & Methodology Docs',
        description:
          'Open the Guide at any time for the plain-English user walkthrough, full Green Book equations, Historic England & ONS API references, and deployment instructions.',
        side: 'bottom',
        align: 'end',
      },
    },
  ];

  driverObj.setSteps(steps);
  window.requestAnimationFrame(() => {
    driverObj.drive();
  });
}
