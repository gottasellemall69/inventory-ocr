import React, { useState } from 'react';
import Head from 'next/head';
import Header from '@/components/Header';
import UploadSection from '@/components/UploadSection';
import BulkProcessingSettings from '@/components/BulkProcessingSettings';
import ProgressSection from '@/components/ProgressSection';
import ResultsSection from '@/components/ResultsSection';
import { useProcessingState } from '@/hooks/useProcessingState';

export default function Home() {
  const [ uploadedImages, setUploadedImages ] = useState( [] );
  const [ inventory, setInventory ] = useState( [] );
  const [ results, setResults ] = useState( [] );

  const {
    processingState,
    updateProcessingState,
    resetProcessingState
  } = useProcessingState();

  return (
    <>
      <Head>
        <title>Yu-Gi-Oh OCR Workbench</title>
        <meta
          name="description"
          content="A neutral, live-scanning workspace for Yu-Gi-Oh OCR, inventory matching, and price review."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <main className="min-h-screen">
        <div className="app-shell">
          <Header
            uploadedCount={ uploadedImages.length }
            inventoryCount={ inventory.length }
            resultCount={ results.length }
            processingState={ processingState }
          />

          <div className="workspace-layout">
            <div className="workspace-main">
              <UploadSection
                uploadedImages={ uploadedImages }
                setUploadedImages={ setUploadedImages }
                inventory={ inventory }
                setInventory={ setInventory }
                processingState={ processingState }
              />

              <ProgressSection
                processingState={ processingState }
                uploadedImages={ uploadedImages }
                inventory={ inventory }
                results={ results }
                setResults={ setResults }
                updateProcessingState={ updateProcessingState }
                resetProcessingState={ resetProcessingState }
              />
            </div>

            <aside className="workspace-side">
              <BulkProcessingSettings />
            </aside>
          </div>

          <ResultsSection results={ results } />
        </div>
      </main>
    </>
  );
}
