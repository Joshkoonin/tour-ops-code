import React, { useState, useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Navbar } from './components/layout/Navbar';
import { Header } from './components/layout/Header';
import { ConflictBanner } from './components/conflicts/ConflictBanner';
import { ConflictView } from './components/conflicts/ConflictView';
import { ItineraryList } from './components/itinerary/ItineraryList';
import { ItineraryBuilder } from './components/itinerary/ItineraryBuilder';
import { LiveClientView } from './components/itinerary/LiveClientView';
import { LiveGuideView } from './components/itinerary/LiveGuideView';
import { LiveFeedbackSurveyView } from './components/itinerary/LiveFeedbackSurveyView';
import { TaskManager } from './components/tasks/TaskManager';
import { InvoicingHub } from './components/invoicing/InvoicingHub';
import { ExpenseTracker } from './components/expenses/ExpenseTracker';
import { ClientCRM } from './components/crm/ClientCRM';
import { SupplierTracker } from './components/suppliers/SupplierTracker';
import { ReportingDashboard } from './components/reporting/ReportingDashboard';
import { NewItineraryModal } from './components/itinerary/NewItineraryModal';
import { KeywordDescriptionLibrary } from './components/itinerary/KeywordDescriptionLibrary';
import { ActivitiesManager } from './components/activities/ActivitiesManager';
import { SupplierInvoicesHub } from './components/invoicing/SupplierInvoicesHub';
import { StaffLoginScreen } from './components/layout/StaffLoginScreen';
import { PassportManifestManager } from './components/passports/PassportManifestManager';
import { TourManagementHub } from './components/tours/TourManagementHub';
import { GlobalPnLStatement } from './components/reporting/GlobalPnLStatement';
import { GeneralExpensesHub } from './components/expenses/GeneralExpensesHub';
import { CalendarHub } from './components/calendar/CalendarHub';
import { MobileAppShell } from './components/layout/MobileAppShell';
import { MorningAccountingScreen } from './components/morning/MorningAccountingScreen';
import { FlightsManager } from './components/flights/FlightsManager';
import { CommunicationsHub } from './components/communications/CommunicationsHub';
import { SettingsView } from './components/settings/SettingsView';

function MainLayout() {
  const {
    activeView,
    setActiveView,
    selectedTripId,
    setSelectedTripId,
    clientPortalTripId,
    guidePortalTripId,
    surveyPortalTripId,
    currentUser,
  } = useApp();

  const [isNewTripModalOpen, setIsNewTripModalOpen] = useState(false);

  // Sync with browser navigation
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'client') {
        setActiveView('client-portal');
      } else if (params.get('view') === 'guide') {
        setActiveView('guide-portal');
      } else if (params.get('view') === 'survey') {
        setActiveView('survey-portal');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [setActiveView]);

  // If viewing standalone client portal (?view=client or activeView === 'client-portal')
  if (activeView === 'client-portal') {
    return (
      <LiveClientView
        tripId={clientPortalTripId || undefined}
        onBackToConsole={() => {
          setActiveView('itineraries');
          // Clean URL params back to standard
          const url = new URL(window.location.href);
          url.searchParams.delete('view');
          url.searchParams.delete('trip');
          url.searchParams.delete('day');
          window.history.pushState({}, '', url.toString());
        }}
      />
    );
  }

  // If viewing standalone tour guide portal (?view=guide or activeView === 'guide-portal')
  if (activeView === 'guide-portal') {
    return (
      <LiveGuideView
        tripId={guidePortalTripId || undefined}
        onBackToConsole={() => {
          setActiveView('itineraries');
          const url = new URL(window.location.href);
          url.searchParams.delete('view');
          url.searchParams.delete('trip');
          window.history.pushState({}, '', url.toString());
        }}
      />
    );
  }

  // If viewing standalone anonymous feedback survey (?view=survey or activeView === 'survey-portal')
  if (activeView === 'survey-portal') {
    return (
      <LiveFeedbackSurveyView
        tripId={surveyPortalTripId || undefined}
        onBackToConsole={() => {
          setActiveView('builder');
          const url = new URL(window.location.href);
          url.searchParams.delete('view');
          url.searchParams.delete('trip');
          window.history.pushState({}, '', url.toString());
        }}
      />
    );
  }

  // When page loads, staff members are logged out and must authenticate
  if (!currentUser) {
    return <StaffLoginScreen />;
  }

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar Navigation */}
      <Navbar />

      {/* Mobile App Shell (App Bar, Drawer, Bottom Tab Bar - only on screens < lg) */}
      <MobileAppShell
        onNewItineraryClick={() => setIsNewTripModalOpen(true)}
        onNewTaskClick={() => setActiveView('tasks')}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          onNewItineraryClick={() => setIsNewTripModalOpen(true)}
          onNewTaskClick={() => setActiveView('tasks')}
        />

        {/* Global Conflict Alert Notification */}
        <ConflictBanner />

        {/* Dynamic View Router with bottom padding on mobile for thumb tab bar */}
        <main className="flex-1 overflow-y-auto pb-24 lg:pb-0">
          {activeView === 'dashboard' && <ReportingDashboard defaultTab="overview" />}
          {activeView === 'calendar' && <CalendarHub />}
          {activeView === 'tour-gross-profit' && <ReportingDashboard defaultTab="tour-gross-profit" />}

          {activeView === 'itineraries' && (
            <ItineraryList
              onOpenBuilder={(tripId) => {
                setSelectedTripId(tripId);
                setActiveView('builder');
              }}
              onNewTrip={() => setIsNewTripModalOpen(true)}
            />
          )}

          {activeView === 'tour-management' && <TourManagementHub />}

          {activeView === 'passports' && <PassportManifestManager />}
          {activeView === 'flights' && <FlightsManager />}

          {activeView === 'keywords' && <KeywordDescriptionLibrary />}
          {activeView === 'activities' && <ActivitiesManager />}

          {activeView === 'builder' && (
            <ItineraryBuilder
              tripId={selectedTripId || 'trip-1'}
              onBack={() => setActiveView('itineraries')}
            />
          )}

          {activeView === 'tasks' && <TaskManager />}

          {activeView === 'invoicing' && <InvoicingHub />}
          {activeView === 'morning-accounting' && <MorningAccountingScreen />}
          {activeView === 'supplier-invoices' && <SupplierInvoicesHub />}

          {activeView === 'expenses' && <ExpenseTracker />}
          {activeView === 'general-expenses' && <GeneralExpensesHub />}
          {activeView === 'pnl-statement' && <GlobalPnLStatement />}

          {activeView === 'crm' && <ClientCRM />}

          {activeView === 'suppliers' && <SupplierTracker />}

          {activeView === 'communications' && <CommunicationsHub />}
          {activeView === 'settings' && <SettingsView />}

          {activeView === 'conflicts' && <ConflictView />}
        </main>
      </div>

      {/* New Itinerary Modal */}
      <NewItineraryModal
        isOpen={isNewTripModalOpen}
        onClose={() => setIsNewTripModalOpen(false)}
        onCreated={(newTripId) => {
          setSelectedTripId(newTripId);
          setActiveView('builder');
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <MainLayout />
    </AppProvider>
  );
}
