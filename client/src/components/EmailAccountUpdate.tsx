import { Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, Stack, TextField } from '@mui/material';
import React, { useState, useEffect } from 'react';
import { patchEmailAccounts } from '../utils/serverFunctions';
import { describeCheckins } from './EmailVolunteerDialog';
import { useAuth0 } from '@auth0/auth0-react';

interface EmailAccountData {
  id: string;
  created_at: string;
  last_updated: string;
  email: string;
  display_name: string;
  user: string;
  checkin_count?: number;
  total_hours?: number | null;
}

interface EmailAccountUpdateProps {
  emailData: EmailAccountData | null;
  open: boolean;
  onClose: () => void;
  onUpdate: () => void;
  onSuccess: () => void;
  onError: () => void;
  // When set, shows a Delink action; linked hours move off this volunteer
  volunteerName?: string;
  onDelinked?: () => void;
}

export default function EmailAccountUpdate({ 
  emailData, 
  open, 
  onClose, 
  onUpdate, 
  onSuccess, 
  onError,
  volunteerName,
  onDelinked
}: EmailAccountUpdateProps) {
  const { getAccessTokenSilently } = useAuth0();
  const [formValues, setFormValues] = useState({
    email: '',
    display_name: ''
  });
  const [isFormValid, setIsFormValid] = useState(false);

  useEffect(() => {
    if (emailData) {
      setFormValues({
        email: emailData.email || '',
        display_name: emailData.display_name || ''
      });
      setIsFormValid(true);
    }
  }, [emailData]);

  const handleInputChange = (e: { target: { name: any; value: any; }; }) => {
    const { name, value } = e.target;
    setFormValues(prev => ({
      ...prev,
      [name]: value
    }));
    
    // Validate form
    const newValues = { ...formValues, [name]: value };
    setIsFormValid(newValues.email.trim() !== '' && newValues.display_name.trim() !== '');
  };

  const handleSubmit = async (e: { preventDefault: () => void; }) => {
    e.preventDefault();
    if (!emailData || !isFormValid) return;

    onUpdate();
    const authToken = await getAccessTokenSilently();
    const res = await patchEmailAccounts(authToken, emailData.id, formValues);
    
    if (!res.error) {
      onSuccess();
      onClose();
    } else {
      onError();
    }
  };

  const handleDelink = async () => {
    if (!emailData) return;
    const confirmed = window.confirm(
      `Delink ${emailData.email} from ${volunteerName}?\n\n` +
      `${volunteerName} will lose ${describeCheckins(emailData)} from their total. ` +
      `The email will move to Volunteers → Unlinked emails, where it can be linked again.`
    );
    if (!confirmed) return;

    const authToken = await getAccessTokenSilently();
    const res = await patchEmailAccounts(authToken, emailData.id, { user: null });
    if (!res.error) {
      onDelinked?.();
      onClose();
    } else {
      onError();
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Update Email Account</DialogTitle>
      <form onSubmit={handleSubmit}>
        <DialogContent>
          <FormControl fullWidth>
            <Stack spacing={2}>
              <TextField
                label="Email"
                name="email"
                value={formValues.email}
                onChange={handleInputChange}
                required
                fullWidth
              />
              <TextField
                label="Display Name"
                name="display_name"
                value={formValues.display_name}
                onChange={handleInputChange}
                required
                fullWidth
              />
            </Stack>
          </FormControl>
        </DialogContent>
        <DialogActions>
          {volunteerName && onDelinked && (
            <Button color="warning" onClick={handleDelink} sx={{ mr: 'auto' }}>
              Delink
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button 
            type="submit" 
            variant="contained" 
            disabled={!isFormValid}
          >
            Update Email Account
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
} 