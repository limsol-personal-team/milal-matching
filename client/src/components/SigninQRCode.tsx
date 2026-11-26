import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import Snackbar from "@mui/material/Snackbar";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import QRCode from "qrcode.react";
import React, { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import AlertToaster from "./AlertToaster";
import { getSignInToken } from "../utils/serverFunctions";
import { useAuth0 } from "@auth0/auth0-react";

const SigninQRCode = () => {
  const { getAccessTokenSilently } = useAuth0();
  const checkinAuthPath = window.location.origin + "/checkin-auth/";
  const [qrCodeData, setQRCodeData] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const qrRef = useRef<HTMLDivElement>(null);
  const [copyMessage, setCopyMessage] = useState("");

  // Alerting
  const [errorStatus, setErrorStatus] = useState(false);
  const alertProps = { errorStatus, setErrorStatus}

  const handleSubmit = async () => {
    setIsLoading(true);
    const authToken = await getAccessTokenSilently();
    const res = await getSignInToken(authToken);
    if (res.error) {
      setErrorStatus(true);
      setIsLoading(false);
    } else {
      const token = res.data.token;
      setIsLoading(false);
      if (!token) {
        setErrorStatus(true);
        return;
      }
      setQRCodeData(token);
    }
  };

  const handleQRCodeClick = () => {
    navigate("/checkin-auth/" + qrCodeData);
  };

  // The QR renders to a canvas (with a white margin so it still scans once pasted)
  const qrBlob = () =>
    new Promise<Blob>((resolve, reject) => {
      const canvas = qrRef.current?.querySelector("canvas");
      if (!canvas) return reject(new Error("No QR code"));
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't draw the image"))), "image/png");
    });

  const handleCopyImage = async () => {
    try {
      // Pass the promise straight to ClipboardItem: Safari only allows the write inside the click itself
      await navigator.clipboard.write([new ClipboardItem({ "image/png": qrBlob() })]);
      setCopyMessage("QR code copied. Paste it into a message or slide");
    } catch {
      setCopyMessage("This browser can't copy images. Use Download instead");
    }
  };

  const handleDownload = async () => {
    try {
      const url = URL.createObjectURL(await qrBlob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `milal-checkin-qr-${new Date().toISOString().slice(0, 10)}.png`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setCopyMessage("Couldn't save the image");
    }
  };


  return (
    <>
      <AlertToaster {...alertProps}/>
      <Button
        variant="contained"
        size="medium"
        onClick={() => {
          handleSubmit();
        }}
      >
        {isLoading ? (
          <CircularProgress size={24} color="inherit" />
        ) : (
          "Generate QR"
        )}
      </Button>
      <br></br>
      <br></br>
      {qrCodeData && (
        <>
          <div ref={qrRef}>
            <QRCode
              size={300}
              includeMargin
              onClick={handleQRCodeClick}
              value={checkinAuthPath + qrCodeData}
            />
          </div>
          <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
            <Button variant="outlined" startIcon={<ContentCopyIcon />} onClick={handleCopyImage}>
              Copy image
            </Button>
            <Button startIcon={<FileDownloadIcon />} onClick={handleDownload}>
              Download PNG
            </Button>
          </Stack>
        </>
      )}
      <Snackbar
        open={!!copyMessage}
        autoHideDuration={4000}
        onClose={() => setCopyMessage("")}
        message={copyMessage}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </>
  );
};

export default SigninQRCode;
