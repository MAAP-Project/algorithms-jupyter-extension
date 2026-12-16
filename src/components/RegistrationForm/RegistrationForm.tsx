import React, { useEffect, useState } from 'react';
import { Box, Typography, IconButton, Tooltip } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import InfoIcon from '@mui/icons-material/Info';
import { MaapSettings, useMaapContext } from '../../MaapContext';
import { IDefaultFileBrowser } from '@jupyterlab/filebrowser';
import { JupyterFrontEnd } from '@jupyterlab/application';
import { IDocumentManager } from '@jupyterlab/docmanager';
import { Notification } from '@jupyterlab/apputils';
import { FORM_FIELDS, ALGORITHM_INPUT_TYPES } from '../../constants';
import { FormRow } from './FormRow';
import { FormSection } from './FormSection';
import { AlgorithmData, AlgorithmInputRow } from '../../types/registration';
import {
  buildAlgorithmConfig,
  getContainerConfigError,
  setInputValue,
  clearForm,
  isOlderConfigVersion,
  inputRowToConfigInput,
  configInputToInputRow,
  createInputRow,
  updateInputRowField
} from './utils';
import { DefaultValueInput } from './DefaultValueInput';
import { createDirectory, createFile } from '../../utils/utils';
import {
  AlgorithmConfig,
  AlgorithmConfigInput
} from '../../types/algorithmConfig';
import { CustomFileDialog } from '../CustomFileDialog/CustomFileDialog';
import * as yaml from 'yaml';
import { MaapApi } from '../../utils/api';
import { TokenModal } from '../TokenModal/TokenModal';

export const RegistrationForm = ({
  jupyterApp,
  fileBrowser,
  docManager,
  api
}: {
  jupyterApp: JupyterFrontEnd;
  fileBrowser: IDefaultFileBrowser;
  docManager: IDocumentManager;
  api: MaapApi;
}) => {
  const { getLatestSettings } = useMaapContext();
  const [settings, setSettings] = useState<MaapSettings | null>(null);
  const [showTokenModal, setShowTokenModal] = useState(false);
  const [showFileDialog, setShowFileDialog] = useState(false);
  const [inputRows, setInputRows] = useState<Array<AlgorithmInputRow>>([]);
  const [useAlgorithmContainer, setUseAlgorithmContainer] = useState(false);
  const [baseContainerURL, setBaseContainerURL] = useState<string>('');
  const [loadedBaseContainerURL, setLoadedBaseContainerURL] =
    useState<string>('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    getLatestSettings().then(s => {
      setSettings(s);
      setBaseContainerURL(prev => prev || s?.defaultAppImage || '');
    });
  }, []);

  const addInputRow = () => {
    setInputRows([...inputRows, createInputRow(crypto.randomUUID())]);
  };

  const removeInputRow = (id: string) => {
    setInputRows(inputRows.filter(row => row.id !== id));
  };

  const updateInputRow = (
    id: string,
    field: keyof AlgorithmInputRow,
    value: string | boolean
  ) => {
    setInputRows(
      inputRows.map(row =>
        row.id === id ? updateInputRowField(row, field, value) : row
      )
    );
  };

  const openFileDialog = () => {
    setShowFileDialog(true);
  };

  const handleFileSelect = (fileContent: any) => {
    populateFormWithConfig(fileContent);
  };

  const populateFormWithConfig = (config: AlgorithmConfig) => {
    clearForm(setInputRows, setUseAlgorithmContainer);
    setShowAdvanced(false);
    if (!config || typeof config !== 'object') {
      Notification.error(
        'Selected file is not a valid algorithm configuration.',
        { autoClose: false }
      );
      return;
    }

    // Load the rest of the config as a best effort so the user can fix it
    const containerError = getContainerConfigError(config);
    if (containerError) {
      console.warn(containerError);
      Notification.warning(containerError, { autoClose: false });
    }

    if (isOlderConfigVersion(config)) {
      Notification.warning(
        'Algorithm configuration that was selected uses an older schema that is no longer supported. Attempted to load anyway.',
        {
          autoClose: false
        }
      );
    }

    config.algorithm_container_url
      ? handleSetUseAlgorithmContainer(true)
      : handleSetUseAlgorithmContainer(false);

    const loaded = config.base_container_url ?? '';
    setLoadedBaseContainerURL(loaded);
    setBaseContainerURL(loaded || settings?.defaultAppImage || '');

    Object.keys(config).forEach(key => {
      if (typeof config[key] !== 'object' || config[key] === null) {
        setInputValue(key, config[key]);
      }
    });

    // Expand the advanced section if the config sets any advanced options
    setShowAdvanced(
      config.time_limit !== undefined && config.time_limit !== null
    );

    // Handle inputs
    // TODO: handle outputs when that is configurable
    if (config.inputs && Array.isArray(config.inputs)) {
      setInputRows(
        config.inputs.map((input: AlgorithmConfigInput) => ({
          id: crypto.randomUUID(),
          ...configInputToInputRow(input)
        }))
      );
    }
  };

  const handleSetUseAlgorithmContainer = (value: boolean) => {
    setUseAlgorithmContainer(value);
    setInputValue(FORM_FIELDS.algorithmContainerURL.pythonic_name, '');
    setInputValue(FORM_FIELDS.buildCommand.pythonic_name, '');
    setLoadedBaseContainerURL('');
    setBaseContainerURL(settings?.defaultAppImage ?? '');
  };

  const handleClearForm = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    clearForm(setInputRows, setUseAlgorithmContainer);
    setShowAdvanced(false);
    setLoadedBaseContainerURL('');
    setBaseContainerURL(settings?.defaultAppImage ?? '');
  };

  const handleFormSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const algorithmData: AlgorithmData = {
      algorithmName: '',
      algorithmVersion: '',
      algorithmDescription: '',
      codeRepository: '',
      runCommand: '',
      ramMin: 0,
      coresMin: 0,
      buildCommand: '',
      baseContainerURL: '',
      algorithmContainerURL: '',
      author: '',
      contributor: '',
      license: '',
      releaseNotes: '',
      citation: '',
      keywords: '',
      inputs: []
    };
    formData.forEach((value, key) => {
      algorithmData[key] = value;
    });

    // User either provides their own container, or uses a generic one provided by MAAP.
    // If both are provided, precedence is given to the custom container the user provides.
    if (algorithmData.algorithmContainerURL) {
      algorithmData.baseContainerURL = null;
      algorithmData.buildCommand = null;
    }

    // Convert numeric fields back to numbers
    if (algorithmData.ramMin) {
      algorithmData.ramMin = Number(algorithmData.ramMin);
    }
    if (algorithmData.coresMin) {
      algorithmData.coresMin = Number(algorithmData.coresMin);
    }
    // Output directory size is optional; a blank value falls back to the
    // default in buildAlgorithmConfig
    if (algorithmData.outdirMax) {
      algorithmData.outdirMax = Number(algorithmData.outdirMax);
    }
    // Time limit is optional; an empty value is dropped in buildAlgorithmConfig
    if (algorithmData.timeLimit) {
      algorithmData.timeLimit = Number(algorithmData.timeLimit);
    }

    if (inputRows.length > 0) {
      algorithmData.inputs = inputRows.map(inputRowToConfigInput);
    }

    const yamlContent = buildAlgorithmConfig(algorithmData);
    if (yamlContent === '') {
      return;
    }
    const path = await createDirectory('algorithm_configs/', jupyterApp);
    const filePath =
      path +
      (algorithmData.algorithmName
        ? algorithmData.algorithmName + '_algorithm_config.yml'
        : 'algorithm_config.yml');
    yamlContent && (await createFile(yamlContent, filePath, jupyterApp));

    const yamlObject = yaml.parse(yamlContent);
    const jsonContent = JSON.stringify(yamlObject, null, 2);

    console.log('Registering: ', jsonContent);
    try {
      await api.registerAlgorithm(jsonContent, jupyterApp);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const is401 = message.includes('HTTP 401');

      if (is401) {
        setShowTokenModal(true);
        return;
      }
      Notification.error(`Failed to register algorithms: ${err}`, {
        autoClose: false
      });
    }
  };

  return (
    <>
      <TokenModal
        open={showTokenModal}
        onClose={() => setShowTokenModal(false)}
        onSubmit={() => setShowTokenModal(false)}
      />
      <div>
        <CustomFileDialog
          open={showFileDialog}
          onClose={() => setShowFileDialog(false)}
          onFileSelect={handleFileSelect}
          jupyterApp={jupyterApp}
          fileBrowser={fileBrowser}
          docManager={docManager}
        />
        <Box sx={{ maxWidth: 800, p: 3 }}>
          <Typography variant="h4" gutterBottom>
            Algorithm Registration
          </Typography>
          <button className="st-button" onClick={openFileDialog}>
            Load Algorithm Configuration
          </button>
          {/* <p className="st-typography-body-small">
            Register your algorithm to the MAAP to run algorithm jobs. See the{' '}
            <a
              href={MAAP_DOCS_REGISTER_ALGORITHM_URL}
              target="_blank"
              style={{ color: '#1976d2', textDecoration: 'underline' }}
            >
              MAAP documentation
            </a>{' '}
            for more information.
          </p> */}
          <form onSubmit={handleFormSubmit}>
            <br></br>
            <FormSection
              title="General Information"
              className="margin-bottom-3"
            >
              <table className="st-table">
                <tbody>
                  <FormRow
                    key={FORM_FIELDS.algorithmName.name}
                    formInput={FORM_FIELDS.algorithmName}
                  />
                  <FormRow
                    key={FORM_FIELDS.algorithmVersion.name}
                    formInput={FORM_FIELDS.algorithmVersion}
                  />
                  <FormRow
                    key={FORM_FIELDS.algorithmDescription.name}
                    formInput={FORM_FIELDS.algorithmDescription}
                  />
                  <FormRow formInput={FORM_FIELDS.codeRepository} />
                  <FormRow
                    key={FORM_FIELDS.runCommand.name}
                    formInput={FORM_FIELDS.runCommand}
                  />
                </tbody>
              </table>
            </FormSection>
            <FormSection title="Build Information" className="margin-bottom-3">
              <table className="st-table">
                <tbody>
                  {/* A table row so the checkbox lines up with the labels of the
                      other Build Information fields */}
                  <tr>
                    <td colSpan={2} className="checkbox-label-cell">
                      <input
                        id="useAlgorithmContainer"
                        type="checkbox"
                        checked={useAlgorithmContainer}
                        onChange={() =>
                          handleSetUseAlgorithmContainer(!useAlgorithmContainer)
                        }
                      />
                      <label htmlFor="useAlgorithmContainer">
                        Use pre-built algorithm container
                      </label>
                    </td>
                  </tr>
                  <div
                    style={{
                      display: useAlgorithmContainer ? 'block' : 'none'
                    }}
                  >
                    <FormRow
                      key={FORM_FIELDS.algorithmContainerURL.name}
                      formInput={FORM_FIELDS.algorithmContainerURL}
                    />
                  </div>
                  <div
                    style={{
                      display: useAlgorithmContainer ? 'none' : 'block'
                    }}
                  >
                    <FormRow
                      key={FORM_FIELDS.baseContainerURL.name}
                      formInput={FORM_FIELDS.baseContainerURL}
                      value={baseContainerURL}
                      onChange={setBaseContainerURL}
                      options={[
                        settings?.defaultAppImage,
                        settings?.currentAppImage,
                        loadedBaseContainerURL
                      ]
                        .filter(
                          (v, i, arr): v is string =>
                            !!v && arr.indexOf(v) === i
                        )
                        .map(v => ({ label: v, value: v }))}
                    />
                    <FormRow
                      key={FORM_FIELDS.buildCommand.name}
                      formInput={FORM_FIELDS.buildCommand}
                    />
                  </div>
                </tbody>
              </table>
            </FormSection>
            <FormSection
              title="Resource Requirements"
              className="margin-bottom-3"
            >
              <table className="st-table">
                <tbody>
                  <FormRow formInput={FORM_FIELDS.ramMin} />
                  <FormRow formInput={FORM_FIELDS.coresMin} />
                  <FormRow formInput={FORM_FIELDS.outdirMax} />
                </tbody>
              </table>
            </FormSection>
            <FormSection title="Metadata" className="margin-bottom-3">
              <table className="st-table">
                <tbody>
                  <FormRow formInput={FORM_FIELDS.author} />
                  <FormRow formInput={FORM_FIELDS.contributor} />
                  <FormRow formInput={FORM_FIELDS.license} />
                  <FormRow formInput={FORM_FIELDS.releaseNotes} />
                  <FormRow formInput={FORM_FIELDS.citation} />
                  <FormRow formInput={FORM_FIELDS.keywords} />
                </tbody>
              </table>
            </FormSection>
            <FormSection
              title="Algorithm Input Parameters"
              className="margin-bottom-3"
            >
              <table className="st-table inputs-table">
                <thead>
                  <tr>
                    <th className="icon-cell"></th>
                    <th>
                      Name <span style={{ color: 'red' }}> *</span>
                    </th>
                    <th>
                      Label <span style={{ color: 'red' }}> *</span>
                    </th>
                    <th>
                      Description <span style={{ color: 'red' }}> *</span>
                    </th>
                    <th>
                      Type <span style={{ color: 'red' }}> *</span>
                    </th>
                    <th className="checkbox-cell">Required?</th>
                    <th className="default-cell">
                      Default Value
                      <Tooltip title="Default values are not needed for optional inputs. If an input is required and no default value is provided, a value must be provided when the job is submitted.">
                        <IconButton
                          size="small"
                          style={{ marginLeft: '8px', padding: '1px' }}
                        >
                          <InfoIcon style={{ fontSize: '14px' }} />
                        </IconButton>
                      </Tooltip>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {inputRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        style={{
                          textAlign: 'center',
                          padding: '20px'
                        }}
                      >
                        <i>No inputs specified</i>
                      </td>
                    </tr>
                  ) : (
                    inputRows.map(row => (
                      <tr key={row.id}>
                        <td className="icon-cell">
                          <Tooltip title="Remove input">
                            <IconButton
                              color="error"
                              size="small"
                              onClick={() => removeInputRow(row.id)}
                              aria-label="Remove input"
                            >
                              <DeleteIcon style={{ fontSize: '16px' }} />
                            </IconButton>
                          </Tooltip>
                        </td>
                        <td>
                          <input
                            type="text"
                            name={`input_${row.id}_name`}
                            placeholder="Enter input name"
                            className="st-input compact"
                            required={true}
                            value={row.name}
                            onChange={e =>
                              updateInputRow(row.id, 'name', e.target.value)
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            name={`input_${row.id}_label`}
                            placeholder="Enter input label"
                            className="st-input compact"
                            required={true}
                            value={row.label}
                            onChange={e =>
                              updateInputRow(row.id, 'label', e.target.value)
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            name={`input_${row.id}_description`}
                            placeholder="Enter input description"
                            className="st-input compact"
                            required={true}
                            value={row.description}
                            onChange={e =>
                              updateInputRow(
                                row.id,
                                'description',
                                e.target.value
                              )
                            }
                          />
                        </td>
                        <td>
                          <select
                            name={`input_${row.id}_type`}
                            required={true}
                            className="st-input compact"
                            value={row.type}
                            onChange={e =>
                              updateInputRow(row.id, 'type', e.target.value)
                            }
                          >
                            {ALGORITHM_INPUT_TYPES.map(type => (
                              <option key={type} value={type}>
                                {type}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="checkbox-cell">
                          <input
                            type="checkbox"
                            name={`input_${row.id}_required`}
                            checked={row.required}
                            onChange={e =>
                              updateInputRow(
                                row.id,
                                'required',
                                e.target.checked
                              )
                            }
                          />
                        </td>
                        <td className="default-cell">
                          {row.required && (
                            <DefaultValueInput
                              name={`input_${row.id}_default`}
                              type={row.type}
                              value={row.default}
                              onChange={value =>
                                updateInputRow(row.id, 'default', value)
                              }
                            />
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                  {/* Add button sits below the last row so users don't have to
                      scroll back up to the header to add another input */}
                  <tr>
                    <td colSpan={7}>
                      {/* type="button" so clicking it doesn't submit the form */}
                      <button
                        type="button"
                        className="st-button secondary add-input-button"
                        onClick={addInputRow}
                      >
                        Add Input
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </FormSection>
            <FormSection
              title="Advanced"
              expanded={showAdvanced}
              onExpandedChange={setShowAdvanced}
            >
              <table className="st-table">
                <tbody>
                  <FormRow formInput={FORM_FIELDS.timeLimit} />
                </tbody>
              </table>
            </FormSection>
            <Box mt={4} sx={{ display: 'flex', gap: 2 }}>
              <button type="submit" className="st-button" disabled={false}>
                Register Algorithm
              </button>
              <button
                className="st-button secondary"
                onClick={e => handleClearForm(e)}
              >
                Clear
              </button>
            </Box>
          </form>
        </Box>
      </div>
    </>
  );
};
