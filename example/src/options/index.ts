/**
 * Localizes the options page and persists its boolean option through a storage item.
 */
import { getUILanguage, t } from '../i18n';
import { logger } from '../w10n/logger';
import { storage } from '../w10n/storage';

const exampleOption = new storage.local.Item('exampleOption', false);
const checkbox = document.querySelector<HTMLInputElement>('#exampleOption')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
let savedValue = false;

void initOptions();

/**
 * Enables editing after the persisted option has loaded successfully.
 */
async function initOptions() {
  localizeOptions();

  try {
    savedValue = await exampleOption.get();
    checkbox.checked = savedValue;
    checkbox.addEventListener('change', saveOption);
    checkbox.disabled = false;
    status.textContent = '';
    logger.info('Options opened');
  } catch (error) {
    status.textContent = t('optionLoadError');
    logger.error('Could not load the option', error);
  }
}

/**
 * Renders the options page text for the active locale.
 */
function localizeOptions() {
  document.documentElement.lang = getUILanguage();
  document.title = t('optionsPageTitle');
  document.querySelector('h1')!.textContent = t('optionsHeading');
  document.querySelector('#optionLabel')!.textContent = t('optionLabel');
  status.textContent = t('optionLoading');
}

/**
 * Persists the selected value and restores the last saved value on failure.
 */
async function saveOption() {
  const nextValue = checkbox.checked;
  checkbox.disabled = true;
  status.textContent = t('optionSaving');
  try {
    savedValue = await exampleOption.set(() => nextValue);
    status.textContent = t('optionSaved');
    logger.info('Example option changed', savedValue);
  } catch (error) {
    checkbox.checked = savedValue;
    status.textContent = t('optionSaveError');
    logger.error('Could not save the option', error);
  } finally {
    checkbox.disabled = false;
  }
}
