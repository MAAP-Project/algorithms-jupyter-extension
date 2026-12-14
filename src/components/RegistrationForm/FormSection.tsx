import React, { useRef, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Typography
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';

export declare type FormSectionProps = {
  title: string;
  children: React.ReactNode;
  // Pass `expanded` and `onExpandedChange` to control the section; otherwise
  // it manages its own state, starting from `defaultExpanded`.
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  defaultExpanded?: boolean;
  className?: string;
};

const INVALID_FIELD_SELECTOR =
  'input:invalid, select:invalid, textarea:invalid';

/**
 * A collapsible section of the registration form, with the title styled like a
 * section header and the expand arrow right next to it.
 *
 * Content stays mounted while collapsed so the form can be populated from a
 * config (via document.querySelector) and its values are still submitted.
 */
export const FormSection = ({
  title,
  children,
  expanded,
  onExpandedChange,
  defaultExpanded = true,
  className
}: FormSectionProps) => {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);
  const isControlled = expanded !== undefined;
  const isExpanded = isControlled ? expanded : internalExpanded;
  const pendingInvalid = useRef<HTMLInputElement | null>(null);

  const setExpanded = (value: boolean) => {
    if (!isControlled) {
      setInternalExpanded(value);
    }
    onExpandedChange?.(value);
  };

  // The browser can't show a validation message for a field in a collapsed
  // section, so the submit silently does nothing. Open the section instead
  // and show the message once the field is visible.
  const handleInvalid = (event: React.FormEvent<HTMLDivElement>) => {
    if (!isExpanded && !pendingInvalid.current) {
      pendingInvalid.current = event.target as HTMLInputElement;
      setExpanded(true);
    }
  };

  const handleEntered = () => {
    const field = pendingInvalid.current;
    pendingInvalid.current = null;
    // Only report the form's first invalid field, matching the browser
    const firstInvalid = field?.form?.querySelector(INVALID_FIELD_SELECTOR);
    if (field && firstInvalid === field) {
      field.reportValidity();
    }
  };

  return (
    <Accordion
      expanded={isExpanded}
      onChange={(_, value) => setExpanded(value)}
      onInvalidCapture={handleInvalid}
      slotProps={{ transition: { onEntered: handleEntered } }}
      disableGutters
      elevation={0}
      className={className}
      sx={{
        bgcolor: 'transparent',
        '&::before': { display: 'none' }
      }}
    >
      <AccordionSummary
        expandIcon={<ExpandMoreIcon />}
        sx={{
          // Line the header up with the form content and keep the arrow
          // right next to the title instead of at the far edge. The header's
          // bottom margin lives here (not on the Typography) so the arrow
          // centers on the text rather than text + margin.
          px: 0,
          minHeight: 'auto',
          mb: theme => `calc(${theme.typography.h6.fontSize} * 0.35)`,
          justifyContent: 'flex-start',
          '& .MuiAccordionSummary-content': {
            flexGrow: 0,
            margin: 0
          }
        }}
      >
        <Typography variant="h6">{title}</Typography>
      </AccordionSummary>
      <AccordionDetails sx={{ px: 0, pt: 0 }}>{children}</AccordionDetails>
    </Accordion>
  );
};
