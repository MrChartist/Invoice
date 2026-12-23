/** A desk's form in a sheet: Cancel and one blue button (`hook` = its data attribute). */
import type { ReactNode } from 'react';
import { t } from '../../i18n';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import { Modal } from './Modal';

export const FormSheet = ({ title, onClose, save, label, hook, close, disabled, children }: { title: string; onClose: () => void; save: () => void; label: string; hook: string; close?: string; disabled?: boolean; children: ReactNode }) => (
  <Modal open onClose={onClose} title={title} footer={<><button type="button" className={controls.btnOutline} onClick={onClose}>{close ?? t('common.cancel')}</button><button type="button" className={controls.btnPrimary} disabled={disabled} onClick={save} {...{ [hook]: '' }}>{label}</button></>}>
    <div className={desk.stack}>{children}</div>
  </Modal>
);
