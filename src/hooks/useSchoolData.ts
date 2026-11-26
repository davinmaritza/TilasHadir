import { useCallback, useEffect, useState } from 'react';
import {
  subscribeAttendance,
  subscribeDisplay,
  subscribeGallery,
  subscribeNews,
  subscribeSettings,
  subscribeStudents,
} from '../lib/dataService';
import type {
  AttendanceRecord,
  DisplayItem,
  GalleryPhoto,
  NewsItem,
  SchoolSettings,
  SessionUser,
  Student,
} from '../types/attendance';

export const DEFAULT_SETTINGS: SchoolSettings = {
  id: 'default',
  schoolName: 'SMKN 13 Bandung',
  department: 'Rekayasa Perangkat Lunak (RPL)',
  entryTime: '07:00',
  lateCutoffTime: '07:15',
  exitTime: '15:00',
  tvBoardStart: '08:00',
  tvBoardTheme: 'light',
  tvBoardEnabled: false,
  faceThreshold: 0.5,
  autoSaveEnabled: true,
  ownerId: '',
};

/** Subscribe to all realtime SSE school topics while a user session is active. */
export function useSchoolData(user: SessionUser | null) {
  const [students, setStudents] = useState<Student[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [settings, setSettings] = useState<SchoolSettings>(DEFAULT_SETTINGS);
  const [newsItems, setNewsItems] = useState<NewsItem[]>([]);
  const [galleryPhotos, setGalleryPhotos] = useState<GalleryPhoto[]>([]);
  const [displayItems, setDisplayItems] = useState<DisplayItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const resetData = useCallback(() => {
    setStudents([]);
    setAttendance([]);
    setSettings(DEFAULT_SETTINGS);
    setNewsItems([]);
    setGalleryPhotos([]);
    setDisplayItems([]);
    setDataLoading(false);
    setDataError(null);
  }, []);

  useEffect(() => {
    if (!user) return;
    setDataLoading(true);
    setDataError(null);

    const onErr = (err: Error) => setDataError(err.message);
    const unsubStudents = subscribeStudents(
      user,
      (list) => {
        setStudents(list);
        setDataLoading(false);
      },
      (err) => {
        setDataError(err.message);
        setDataLoading(false);
      }
    );
    const unsubAttendance = subscribeAttendance(user, setAttendance, onErr);
    const unsubSettings = subscribeSettings(
      user,
      (cfg) => {
        if (cfg) setSettings(cfg);
      },
      onErr
    );
    const unsubNews = subscribeNews(user, setNewsItems, onErr);
    const unsubGallery = subscribeGallery(user, setGalleryPhotos, onErr);
    const unsubDisplay = subscribeDisplay(setDisplayItems, onErr);

    return () => {
      unsubDisplay();
      unsubStudents();
      unsubAttendance();
      unsubSettings();
      unsubNews();
      unsubGallery();
    };
  }, [user]);

  return {
    students,
    attendance,
    settings,
    newsItems,
    galleryPhotos,
    displayItems,
    dataLoading,
    dataError,
    resetData,
  };
}
