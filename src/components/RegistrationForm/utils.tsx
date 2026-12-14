import { DEFAULT_OUTDIR_MAX_GB, FORM_FIELDS } from '../../constants';
import {
  AlgorithmConfig,
  AlgorithmConfigInput
} from '../../types/algorithmConfig';
import { AlgorithmData, AlgorithmInputRow } from '../../types/registration';
import { getPythonFromJSName } from '../../utils/utils';
import * as yaml from 'yaml';

const _validateRAMMin = (ramMin: any) => {
  let msg = '';
  if (!ramMin) {
    msg =
      'Please specify the minimum amount of RAM required for the algorithm.';
    console.error(msg);
    alert(msg);
    return false;
  }

  if (ramMin > 128 || ramMin < 1) {
    msg = 'Minimum RAM must be between 1 and 128';
    console.error(msg);
    alert(msg);
    return false;
  }
  return true;
};

const _validateCoresMin = (coresMin: any) => {
  let msg = '';
  if (!coresMin) {
    msg =
      'Please specify the minimum number of cores required for the algorithm.';
    console.error(msg);
    alert(msg);
    return false;
  }

  if (coresMin > 32 || coresMin < 1) {
    msg = 'Minimum number of cores must be between 1 and 32';
    console.error(msg);
    alert(msg);
    return false;
  }
  return true;
};

const _validateTimeLimit = (timeLimit: any) => {
  // Time limit is optional
  if (timeLimit === undefined || timeLimit === null || timeLimit === '') {
    return true;
  }

  const value = Number(timeLimit);
  if (!Number.isInteger(value) || value < 1) {
    const msg = 'Time limit must be a whole number of seconds (at least 1)';
    console.error(msg);
    alert(msg);
    return false;
  }
  return true;
};

const _validateOutdirMax = (outdirMax: any) => {
  const value = Number(outdirMax);
  if (!Number.isInteger(value) || value < 1) {
    const msg =
      'Output directory size must be a whole number of GB (at least 1)';
    console.error(msg);
    alert(msg);
    return false;
  }
  return true;
};

const _validateAlgorithmName = (algorithmName: string) => {
  let msg = '';
  if (!algorithmName) {
    msg = 'algorithm_name is required';
    console.error(msg);
    alert(msg);
    return false;
  }

  if (algorithmName.length < 2 || algorithmName.length > 255) {
    msg = 'algorithm_name must be between 2 and 255 characters long';
    console.error(msg);
    alert(msg);
    return false;
  }

  const pattern = /^[a-z0-9_-]+$/;
  if (!pattern.test(algorithmName)) {
    msg =
      'algorithm_name can only contain lowercase letters, digits, hyphens (-), and underscores (_)';
    console.error(msg);
    alert(msg);
    return false;
  }
  return true;
};

const _validateAlgorithmVersion = (algorithmVersion: string) => {
  let msg = '';
  if (!algorithmVersion) {
    msg = 'algorithm_version is required';
    console.error(msg);
    alert(msg);
    return false;
  }

  if (algorithmVersion.length > 128) {
    msg = 'algorithm_version can be up to 128 characters long';
    console.error(msg);
    alert(msg);
    return false;
  }

  const pattern = /^[a-zA-Z0-9_][a-zA-Z0-9._-]{0,127}$/;
  if (!pattern.test(algorithmVersion)) {
    msg =
      'algorithm_version must start with a letter, digit, or underscore and can only contain letters, digits, underscores (_), periods (.), and dashes (-)';
    console.error(msg);
    alert(msg);
    return false;
  }
  return true;
};

export const getContainerConfigError = (config: AlgorithmConfig): string => {
  if (!config.algorithm_container_url && !config.base_container_url) {
    return "INVALID ALGORITHM CONFIG: Either 'algorithm_container_url' or 'base_container_url' and 'build_command' must be provided";
  }
  return '';
};

// need to differentiate between valid for loading into the UI (does not need all fields to be present as user may modify)
// versus valid for submission, where we need to check for missing fields.)
export const isValidAlgorithmConfig = (
  config: AlgorithmConfig,
  checkIsValidForSubmit: boolean
): boolean => {
  console.log('Algo config: ', config);
  const msg = getContainerConfigError(config);

  if (checkIsValidForSubmit) {
    if (!_validateAlgorithmName(config.algorithm_name)) {
      return false;
    }
    if (!_validateAlgorithmVersion(config.algorithm_version)) {
      return false;
    }
    if (!_validateRAMMin(config.ram_min)) {
      return false;
    }
    if (!_validateCoresMin(config.cores_min)) {
      return false;
    }
    if (!_validateOutdirMax(config.outdir_max)) {
      return false;
    }
    if (!_validateTimeLimit(config.time_limit)) {
      return false;
    }
  }

  if (msg) {
    console.error(msg);
    alert(msg);
    return false;
  }

  return true;
};

export const isOlderConfigVersion = (config: AlgorithmConfig): boolean => {
  return ['file', 'config', 'positional'].some(key =>
    Object.prototype.hasOwnProperty.call(config.inputs ?? {}, key)
  );
};

const NUMERIC_INPUT_TYPES = ['int', 'long', 'float', 'double'];

// Form defaults are strings; convert them to the input's declared type so
// values like 0 and false are written to the config as numbers/booleans.
export const parseInputDefault = (
  value: string | number | boolean | undefined | null,
  type: string
): string | number | boolean => {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  if (trimmed === '') {
    return '';
  }
  const baseType = type.replace(/\?$/, '');
  if (NUMERIC_INPUT_TYPES.includes(baseType) && !isNaN(Number(trimmed))) {
    return Number(trimmed);
  }
  if (baseType === 'boolean') {
    if (trimmed.toLowerCase() === 'true') {
      return true;
    }
    if (trimmed.toLowerCase() === 'false') {
      return false;
    }
  }
  return value;
};

// A new, empty row for the registration form's inputs table.
export const createInputRow = (id: string): AlgorithmInputRow => ({
  id,
  name: '',
  label: '',
  description: '',
  default: '',
  type: 'string',
  required: false
});

// Apply a field change to an inputs table row. Changing the type clears the
// default so a value entered for the previous type doesn't carry over.
export const updateInputRowField = (
  row: AlgorithmInputRow,
  field: keyof AlgorithmInputRow,
  value: string | boolean
): AlgorithmInputRow => {
  if (field === 'type' && value !== row.type) {
    return { ...row, type: value as string, default: '' };
  }
  return { ...row, [field]: value };
};

// Convert a row from the registration form's inputs table into a config input.
// Optional inputs are marked with a trailing '?' on the type.
export const inputRowToConfigInput = (
  row: AlgorithmInputRow
): AlgorithmConfigInput => ({
  name: row.name,
  label: row.label,
  doc: row.description,
  type: row.required ? row.type : `${row.type}?`,
  default: row.required ? row.default : ''
});

// Convert a config input into a row for the registration form's inputs table.
export const configInputToInputRow = (
  input: AlgorithmConfigInput
): Omit<AlgorithmInputRow, 'id'> => ({
  name: input.name || '',
  label: input.label || '',
  description: input.doc || '',
  default:
    input.default === undefined || input.default === null
      ? ''
      : String(input.default),
  type: (input.type || 'string').replace(/\?$/, ''),
  required: !(input.type || '').endsWith('?')
});

export const buildAlgorithmConfig = (data: AlgorithmData): string => {
  const configData: AlgorithmConfig = {
    algorithm_name: '',
    algorithm_version: '',
    algorithm_description: '',
    code_repository: '',
    run_command: '',
    build_command: '',
    ram_min: 0,
    cores_min: 0,
    algorithm_container_url: '',
    base_container_url: '',
    author: '',
    contributor: '',
    license: '',
    release_notes: '',
    citation: '',
    keywords: '',
    inputs: [],
    outputs: [],
    outdir_max: DEFAULT_OUTDIR_MAX_GB
  };

  Object.keys(data).forEach(key => {
    const pythonName = getPythonFromJSName(key);
    if (pythonName !== '') {
      configData[pythonName] = data[key];
    }
  });

  if (data.inputs && data.inputs.length > 0) {
    configData.inputs = [];
    data.inputs.forEach((input: AlgorithmConfigInput) => {
      configData.inputs.push({
        name: input.name || '',
        label: input.label || '',
        doc: input.doc || '',
        type: input.type || '',
        default: parseInputDefault(input.default, input.type || '')
      });
    });
  }

  // Remove empty string entries
  Object.keys(configData).forEach(key => {
    if (configData[key] === '') {
      delete configData[key];
    }
  });

  // Time limit is optional; omit it entirely when not provided
  if (
    configData.time_limit === undefined ||
    configData.time_limit === null ||
    Number.isNaN(configData.time_limit)
  ) {
    delete configData.time_limit;
  }

  if (configData.inputs && configData.inputs.length > 0) {
    Object.keys(configData.inputs).forEach(key => {
      Object.keys(configData.inputs[key]).forEach(subKey => {
        if (configData.inputs[key][subKey] === '') {
          delete configData.inputs[key][subKey];
        }
      });
    });
  }

  // Output directory size is optional; fall back to the default when not provided
  if (
    configData.outdir_max === undefined ||
    configData.outdir_max === null ||
    Number.isNaN(configData.outdir_max)
  ) {
    configData.outdir_max = DEFAULT_OUTDIR_MAX_GB;
  }
  configData.outputs.push({
    name: 'out',
    type: 'Directory'
  });

  if (!isValidAlgorithmConfig(configData, true)) {
    console.error('Invalid algorithm config');
    return '';
  }

  return yaml.stringify(configData);
};

export const setInputValue = (name: string, value: any) => {
  // for each formfield that has pythonic name match, get that name
  const formFields = Object.values(FORM_FIELDS);
  const formField = formFields.find(field => field.pythonic_name === name);
  if (formField) {
    const inputElement = document.querySelector(
      `input[name="${formField.name}"]`
    ) as HTMLInputElement;
    if (inputElement) {
      inputElement.value = value;
    }
  }
  return false;
};

export const clearForm = (
  setInputRows?: (rows: Array<any>) => void,
  setUseAlgorithmContainer?: (value: boolean) => void
) => {
  Object.values(FORM_FIELDS).forEach(field => {
    const inputElement = document.querySelector(
      `input[name="${field.name}"]`
    ) as HTMLInputElement;
    if (inputElement) {
      // Restore the field's default (if any) rather than leaving it blank
      inputElement.value = field.default ?? '';
    }
  });

  if (setInputRows) {
    setInputRows([]);
  }

  if (setUseAlgorithmContainer) {
    setUseAlgorithmContainer(false);
  }
};
