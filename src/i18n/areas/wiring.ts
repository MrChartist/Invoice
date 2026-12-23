/**
 * Phase 7 integration pass: strings for the entry points that connect the Tally-parity packages
 * (palette destinations, edit-log button, approvals badge, branch select, vendor bank details,
 * notification-bell notices). Imported only by lazy chunks (palette, editor, lists, bell provider).
 */
import { defineArea } from '../area';

export const wireT = defineArea(
  {
    editLog: 'Edit log',
    altCHint: 'Tip: press Alt+C on an account to create a new ledger.',
    pendingApproval: 'Pending approval',
    rejectedApproval: 'Rejected',

    branch: 'Branch / location',
    branchAuto: 'Automatic (from profile / GSTIN)',

    vendorBank: 'Bank details (e-payments and payment advice)',
    bankAccountNo: 'Account number',
    bankIfsc: 'IFSC',
    bankName: 'Bank name',
    beneficiary: 'Name on the account (if different)',
    ifscInvalid: 'The IFSC should look like HDFC0001234.',

    startNewYear: 'Start new year',
    importTally: 'Import from Tally',

    groupTally: 'Tally screens',
    pAccountsInfo: 'Accounts Info (groups, ledgers, opening balances)',
    pYearEnd: 'Start new year (year-end checklist)',
    pTallyImport: 'Import from Tally (masters, openings, vouchers)',
    pDepositSlip: 'Bank deposit slip',
    pPaymentAdvice: 'Payment advice',
    pEpay: 'Bank e-payment file',
    pCashTally: 'Day-end cash tally',
    pTds: 'TDS & TCS payables (26Q / 27EQ, challans)',
    pRatio: 'Ratio analysis',
    pSetoff: 'GST set-off & PMT-06 payment',
    pPurchaseReturn: 'Purchase return (debit note)',
    pGrn: 'Receipt note (GRN)',
    pMfg: 'Manufacturing journal',
    pReturnExchange: 'POS return / exchange',
    pGateway: 'Tally screen (Gateway of Tally)',

    nApprovals: '{n} document(s) waiting for your approval',
    nApprovalsDetail: '{list}. Clerks saved these as drafts until you approve.',
    nApprovalsCta: 'Review approvals',
    nAmcTitle: 'AMC: {text}',
    nAmcCta: 'Open AMC contracts',
    nSetoffTitle: 'GST set-off for {period} not posted',
    nSetoffDetail: 'GSTR-3B / payment due {date}. Post the set-off and PMT-06 challan in the GST page (working paper: verify with your CA).',
    nSetoffCta: 'Open set-off',
  },
  {
    editLog: 'संपादन लॉग',
    altCHint: 'सुझाव: नया खाता बनाने के लिए खाते पर Alt+C दबाएँ।',
    pendingApproval: 'स्वीकृति लंबित',
    rejectedApproval: 'अस्वीकृत',

    branch: 'शाखा / स्थान',
    branchAuto: 'स्वचालित (प्रोफ़ाइल / GSTIN से)',

    vendorBank: 'बैंक विवरण (ई-भुगतान और भुगतान सूचना)',
    bankAccountNo: 'खाता नंबर',
    bankIfsc: 'IFSC',
    bankName: 'बैंक का नाम',
    beneficiary: 'खाते पर नाम (यदि अलग हो)',
    ifscInvalid: 'IFSC इस प्रकार होना चाहिए: HDFC0001234।',

    startNewYear: 'नया वर्ष शुरू करें',
    importTally: 'Tally से आयात करें',

    groupTally: 'Tally स्क्रीन',
    pAccountsInfo: 'खाता जानकारी (समूह, खाते, प्रारंभिक शेष)',
    pYearEnd: 'नया वर्ष शुरू करें (वर्षांत सूची)',
    pTallyImport: 'Tally से आयात करें (मास्टर, प्रारंभिक शेष, वाउचर)',
    pDepositSlip: 'बैंक जमा पर्ची',
    pPaymentAdvice: 'भुगतान सूचना',
    pEpay: 'बैंक ई-भुगतान फ़ाइल',
    pCashTally: 'दिनांत नकद मिलान',
    pTds: 'TDS और TCS देय (26Q / 27EQ, चालान)',
    pRatio: 'अनुपात विश्लेषण',
    pSetoff: 'GST समायोजन और PMT-06 भुगतान',
    pPurchaseReturn: 'खरीद वापसी (डेबिट नोट)',
    pGrn: 'प्राप्ति नोट (GRN)',
    pMfg: 'निर्माण जर्नल',
    pReturnExchange: 'POS वापसी / बदलाव',
    pGateway: 'टैली स्क्रीन',

    nApprovals: '{n} दस्तावेज़ आपकी स्वीकृति की प्रतीक्षा में',
    nApprovalsDetail: '{list}। आपकी स्वीकृति तक क्लर्क ने इन्हें ड्राफ़्ट के रूप में सहेजा है।',
    nApprovalsCta: 'स्वीकृतियाँ देखें',
    nAmcTitle: 'AMC: {text}',
    nAmcCta: 'AMC अनुबंध खोलें',
    nSetoffTitle: '{period} का GST समायोजन दर्ज नहीं',
    nSetoffDetail: 'GSTR-3B / भुगतान की अंतिम तिथि {date}। GST पेज में समायोजन और PMT-06 चालान दर्ज करें (कार्य-पत्र: अपने CA से जाँच कराएँ)।',
    nSetoffCta: 'समायोजन खोलें',
  },
);
