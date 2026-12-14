import * as yaml from 'yaml';
import {
  buildAlgorithmConfig,
  configInputToInputRow,
  createInputRow,
  getContainerConfigError,
  inputRowToConfigInput,
  parseInputDefault,
  updateInputRowField
} from '../utils';
import {
  AlgorithmConfig,
  AlgorithmConfigInput
} from '../../../types/algorithmConfig';
import { AlgorithmData, AlgorithmInputRow } from '../../../types/registration';

const baseAlgorithmData = (): AlgorithmData => ({
  algorithmName: 'test-algorithm',
  algorithmVersion: 'main',
  algorithmDescription: 'Test algorithm',
  codeRepository: 'https://github.com/MAAP-Project/test-algorithm.git',
  runCommand: 'test-algorithm/run.sh',
  ramMin: 5,
  coresMin: 1,
  buildCommand: 'test-algorithm/build.sh',
  baseContainerURL: 'ghcr.io/maap-project/maap-base:latest',
  algorithmContainerURL: '',
  author: 'MAAP',
  contributor: '',
  license: '',
  releaseNotes: '',
  citation: '',
  keywords: '',
  inputs: []
});

const inputRow = (
  overrides: Partial<AlgorithmInputRow> = {}
): AlgorithmInputRow => ({
  id: 'row-1',
  name: 'input_name',
  label: 'Input label',
  description: 'Input description',
  type: 'string',
  default: '',
  required: true,
  ...overrides
});

const buildConfigInputs = (rows: AlgorithmInputRow[]) => {
  const data = baseAlgorithmData();
  data.inputs = rows.map(inputRowToConfigInput);
  const content = buildAlgorithmConfig(data);
  expect(content).not.toBe('');
  return yaml.parse(content).inputs as AlgorithmConfigInput[];
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  window.alert = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('parseInputDefault', () => {
  it.each([
    ['0', 'int', 0],
    ['0', 'long', 0],
    ['0', 'float', 0],
    ['0.0', 'double', 0],
    ['0', 'int?', 0],
    ['False', 'boolean', false],
    ['false', 'boolean', false],
    ['FALSE', 'boolean?', false],
    ['True', 'boolean', true],
    ['0', 'string', '0'],
    ['False', 'string', 'False'],
    ['abc', 'int', 'abc'],
    ['', 'int', ''],
    ['   ', 'string', ''],
    [undefined, 'string', ''],
    [null, 'string', ''],
    [0, 'int', 0],
    [false, 'boolean', false]
  ])('parses %p with type %p as %p', (value, type, expected) => {
    expect(parseInputDefault(value, type)).toBe(expected);
  });
});

describe('buildAlgorithmConfig', () => {
  it('preserves falsy defaults for required inputs', () => {
    const inputs = buildConfigInputs([
      inputRow({ name: 'count', type: 'int', default: '0' }),
      inputRow({ name: 'scale', type: 'float', default: '0' }),
      inputRow({ name: 'verbose', type: 'boolean', default: 'False' }),
      inputRow({ name: 'label', type: 'string', default: '0' })
    ]);

    expect(inputs.map(input => input.default)).toEqual([0, 0, false, '0']);
  });

  it('omits the default when none is provided', () => {
    const [input] = buildConfigInputs([inputRow({ type: 'int', default: '' })]);

    expect(input).not.toHaveProperty('default');
  });

  it('generates a valid config with required and optional inputs', () => {
    const inputs = buildConfigInputs([
      inputRow({ name: 'granule', type: 'File', default: '' }),
      inputRow({ name: 'iterations', type: 'int', default: '10' }),
      inputRow({ name: 'bbox', type: 'string', required: false }),
      inputRow({
        name: 'threshold',
        type: 'float',
        required: false,
        default: '0.5'
      })
    ]);

    expect(inputs).toEqual([
      {
        name: 'granule',
        label: 'Input label',
        doc: 'Input description',
        type: 'File'
      },
      {
        name: 'iterations',
        label: 'Input label',
        doc: 'Input description',
        type: 'int',
        default: 10
      },
      {
        name: 'bbox',
        label: 'Input label',
        doc: 'Input description',
        type: 'string?'
      },
      {
        // Defaults are not captured for optional inputs
        name: 'threshold',
        label: 'Input label',
        doc: 'Input description',
        type: 'float?'
      }
    ]);
    inputs.forEach(input => expect(input).not.toHaveProperty('required'));
  });

  it('returns an empty string for an invalid config', () => {
    const data = baseAlgorithmData();
    data.algorithmName = 'Invalid Name';
    data.inputs = [inputRowToConfigInput(inputRow())];

    expect(buildAlgorithmConfig(data)).toBe('');
  });
});

describe('buildAlgorithmConfig time limit', () => {
  const buildWithTimeLimit = (timeLimit: AlgorithmData['timeLimit']) => {
    const data = baseAlgorithmData();
    data.timeLimit = timeLimit;
    return buildAlgorithmConfig(data);
  };

  it.each([[''], [undefined], [NaN]])(
    'omits time_limit when the value is %p',
    timeLimit => {
      const content = buildWithTimeLimit(timeLimit as any);
      expect(content).not.toBe('');
      expect(yaml.parse(content)).not.toHaveProperty('time_limit');
    }
  );

  it('includes time_limit as a number when provided', () => {
    const content = buildWithTimeLimit(3600);
    expect(yaml.parse(content).time_limit).toBe(3600);
  });

  it.each([[-5], [0], [1.5]])(
    'rejects an invalid time limit of %p',
    timeLimit => {
      expect(buildWithTimeLimit(timeLimit)).toBe('');
      expect(window.alert).toHaveBeenCalled();
    }
  );
});

describe('buildAlgorithmConfig outdir_max', () => {
  const buildWithOutdirMax = (outdirMax: AlgorithmData['outdirMax']) => {
    const data = baseAlgorithmData();
    data.outdirMax = outdirMax;
    return buildAlgorithmConfig(data);
  };

  it.each([[undefined], ['']])(
    'defaults outdir_max to 20 when the value is %p',
    outdirMax => {
      const content = buildWithOutdirMax(outdirMax);
      expect(content).not.toBe('');
      expect(yaml.parse(content).outdir_max).toBe(20);
    }
  );

  it('uses the provided outdir_max', () => {
    const content = buildWithOutdirMax(50);
    expect(yaml.parse(content).outdir_max).toBe(50);
  });

  it.each([[0], [-1], [2.5]])(
    'rejects an invalid outdir_max of %p',
    outdirMax => {
      expect(buildWithOutdirMax(outdirMax)).toBe('');
      expect(window.alert).toHaveBeenCalled();
    }
  );
});

describe('configInputToInputRow', () => {
  it('loads a required input', () => {
    expect(
      configInputToInputRow({
        name: 'granule',
        label: 'Granule',
        doc: 'Input granule',
        type: 'File'
      })
    ).toEqual({
      name: 'granule',
      label: 'Granule',
      description: 'Input granule',
      type: 'File',
      default: '',
      required: true
    });
  });

  it('loads an optional input and strips the trailing ?', () => {
    expect(
      configInputToInputRow({
        name: 'bbox',
        label: 'Bounding box',
        doc: 'Bounding box',
        type: 'string?'
      })
    ).toEqual({
      name: 'bbox',
      label: 'Bounding box',
      description: 'Bounding box',
      type: 'string',
      default: '',
      required: false
    });
  });

  it.each([
    [0, 'int', '0'],
    [false, 'boolean', 'false'],
    [0.5, 'float', '0.5'],
    ['abc', 'string', 'abc']
  ])('loads a default of %p (type %p) as %p', (value, type, expected) => {
    const row = configInputToInputRow({
      name: 'input',
      label: 'Input',
      doc: 'Input',
      type,
      default: value
    });
    expect(row.default).toBe(expected);
    expect(row.required).toBe(true);
  });

  it('round-trips a loaded config back to the same inputs', () => {
    const original = buildConfigInputs([
      inputRow({ name: 'count', type: 'int', default: '0' }),
      inputRow({ name: 'verbose', type: 'boolean', default: 'false' }),
      inputRow({ name: 'bbox', type: 'string', required: false })
    ]);

    const reloaded = buildConfigInputs(
      original.map((input, i) => ({
        id: `row-${i}`,
        ...configInputToInputRow(input)
      }))
    );

    expect(reloaded).toEqual(original);
  });
});

describe('getContainerConfigError', () => {
  it('returns an error when no container URL is provided', () => {
    const config = { algorithm_name: 'test' } as AlgorithmConfig;

    expect(getContainerConfigError(config)).toContain(
      "Either 'algorithm_container_url' or 'base_container_url'"
    );
  });

  it.each([
    [{ algorithm_container_url: 'ghcr.io/maap-project/algo:latest' }],
    [{ base_container_url: 'ghcr.io/maap-project/maap-base:latest' }]
  ])('returns no error for %p', partialConfig => {
    expect(getContainerConfigError(partialConfig as AlgorithmConfig)).toBe('');
  });
});

describe('createInputRow', () => {
  it('creates an optional string input by default', () => {
    expect(createInputRow('row-1')).toEqual({
      id: 'row-1',
      name: '',
      label: '',
      description: '',
      default: '',
      type: 'string',
      required: false
    });
  });
});

describe('updateInputRowField', () => {
  it('updates the given field', () => {
    const row = inputRow({ default: '5' });
    expect(updateInputRowField(row, 'name', 'count')).toEqual({
      ...row,
      name: 'count'
    });
    expect(updateInputRowField(row, 'required', false)).toEqual({
      ...row,
      required: false
    });
  });

  it('clears the default when the type changes', () => {
    const row = inputRow({ type: 'string', default: 'hello' });
    expect(updateInputRowField(row, 'type', 'int')).toEqual({
      ...row,
      type: 'int',
      default: ''
    });
  });

  it('keeps the default when the same type is selected again', () => {
    const row = inputRow({ type: 'int', default: '5' });
    expect(updateInputRowField(row, 'type', 'int')).toEqual(row);
  });

  it('does not modify the original row', () => {
    const row = inputRow({ type: 'string', default: 'hello' });
    updateInputRowField(row, 'type', 'int');
    expect(row).toEqual(inputRow({ type: 'string', default: 'hello' }));
  });
});

describe('configInputToInputRow type fallback', () => {
  it('treats an input with no type as a required string', () => {
    expect(
      configInputToInputRow({
        name: 'label',
        label: 'Label',
        doc: 'Label',
        type: ''
      })
    ).toMatchObject({
      type: 'string',
      required: true
    });
  });
});
