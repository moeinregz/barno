import TeamTasks from "./pages/TeamTasks";
import AmbassadorFund from "./pages/AmbassadorFund";
import ReceiverFund from "./pages/ReceiverFund";
import PettyCash from "./pages/PettyCash";
import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";

import Home from "./pages/Home";
import Login from "./pages/Login";
import ForgotPassword from "./pages/ForgotPassword";
import TrackPublic from "./pages/TrackPublic";
import DriverDelivery from "./pages/DriverDelivery";
import ConfirmDelivery from "./pages/ConfirmDelivery";
import CrmErm from "./pages/CrmErm";
import ServicesIndex from "./pages/ServicesIndex";
import ServiceDetail from "./pages/ServiceDetail";
import BlogIndex from "./pages/BlogIndex";
import ArticleDetail from "./pages/ArticleDetail";
import NotFound from "./pages/NotFound";
import WorkHome from "./pages/WorkHome";
import PickupContracts from "./pages/PickupContracts";
import Dashboard from "./pages/Dashboard";
import InvoiceForm from "./pages/InvoiceForm";
import InvoiceEntry from "./pages/InvoiceEntry";
import CompanyInvoiceForm from "./pages/CompanyInvoiceForm";
import InvoiceDetail from "./pages/InvoiceDetail";
import ParcelReceipt from "./pages/ParcelReceipt";
import InvoiceLabelsPrint from "./pages/InvoiceLabelsPrint";
import InvoicePrint from "./pages/InvoicePrint";
import InvoiceReceiptsPrint from "./pages/InvoiceReceiptsPrint";
import InvoiceDocPrint from "./pages/InvoiceDocPrint";
import WarehouseBijakPrint from "./pages/WarehouseBijakPrint";
import WarehouseExit from "./pages/WarehouseExit";
import PendingApprovals from "./pages/PendingApprovals";
import PendingFoxproEntries from "./pages/PendingFoxproEntries";
import PaymentRequests from "./pages/PaymentRequests";
import MyRequests from "./pages/MyRequests";
import PartnersAdmin from "./pages/PartnersAdmin";
import WarehousesAdmin from "./pages/WarehousesAdmin";
import EmployeesAdmin from "./pages/EmployeesAdmin";
import LeadsAdmin from "./pages/LeadsAdmin";
import Tickets from "./pages/Tickets";
import Notifications from "./pages/Notifications";
import RouteFinder from "./pages/RouteFinder";
import SmsPanel from "./pages/SmsPanel";
import PakshomaTest from "./pages/PakshomaTest";
import PakshomaLoadPrint from "./pages/PakshomaLoadPrint";
import Maintenance from "./pages/Maintenance";
import BaseData from "./pages/BaseData";
import Accounts from "./components/Accounts";
import FinanceLedger from "./pages/FinanceLedger";
import FinanceEntry from "./pages/FinanceEntry";
import FinanceInvoiceCosts from "./pages/FinanceInvoiceCosts";
import WarehouseStock from "./pages/WarehouseStock";
import ArrivalStatus from "./pages/ArrivalStatus";
import ReportAffairs from "./pages/ReportAffairs";
import ReportStatement from "./pages/ReportStatement";
import ReportSpecial from "./pages/ReportSpecial";
import FinanceReport from "./pages/FinanceReport";
import DeliveryCodes from "./pages/DeliveryCodes";
import TicketDetail from "./pages/TicketDetail";
import FinancialFund from "./pages/FinancialFund";

// /invoices/new means different things depending on who's asking: admin
// gets the full manual entry form, a company gets the "submit for approval"
// form. Admin/Employee get the full InvoiceEntry form.
function NewInvoiceRoute() {
  const { user } = useAuth();
  if (user?.role === "COMPANY") return <CompanyInvoiceForm />;
  return <InvoiceEntry />; // ادمین و کارمند: فرم کامل ثبت فاکتور (InvoiceForm قدیمی نگه داشته شده)
}

export default function App() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <Login />} />
      <Route path="/forgot-password" element={user ? <Navigate to="/dashboard" replace /> : <ForgotPassword />} />
      <Route path="/track" element={<TrackPublic />} />
      {/* صفحه‌ی عمومی راننده: ثبت کد تحویل بدون ورود */}
      <Route path="/driver" element={<DriverDelivery />} />
      {/* تایید دریافت بار توسط گیرنده (لینک پیامک مرحله‌ی رسید به مقصد) */}
      <Route path="/c/:code/:sig" element={<ConfirmDelivery />} />
      <Route path="/services" element={<ServicesIndex />} />
      <Route path="/services/:slug" element={<ServiceDetail />} />
      <Route path="/blog" element={<BlogIndex />} />
      <Route path="/blog/:slug" element={<ArticleDetail />} />
      <Route path="/404" element={<NotFound />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            {user?.role === "COMPANY" ? <Dashboard /> : <WorkHome />}
          </ProtectedRoute>
        }
      />
      <Route
        path="/invoices/new"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE", "COMPANY"]}>
            <NewInvoiceRoute />
          </ProtectedRoute>
        }
      />
      <Route
        path="/invoices/pending"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE"]}>
            <PendingApprovals />
          </ProtectedRoute>
        }
      />
      <Route
        path="/invoices/pending-foxpro"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE"]}>
            <PendingFoxproEntries />
          </ProtectedRoute>
        }
      />
      <Route
        path="/payment-requests"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <PaymentRequests />
          </ProtectedRoute>
        }
      />
      <Route
        path="/my-requests"
        element={
          <ProtectedRoute roles={["COMPANY"]}>
            <MyRequests />
          </ProtectedRoute>
        }
      />
      <Route
        path="/invoices/:id"
        element={
          <ProtectedRoute>
            <InvoiceDetail />
          </ProtectedRoute>
        }
      />
      <Route
        path="/parcels/:id/receipt"
        element={
          <ProtectedRoute>
            <ParcelReceipt />
          </ProtectedRoute>
        }
      />
      <Route
        path="/invoices/:id/print-labels"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE", "COMPANY"]}>
            <InvoiceLabelsPrint />
          </ProtectedRoute>
        }
      />
      <Route
        path="/invoices/:id/print"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE"]}>
            <InvoicePrint />
          </ProtectedRoute>
        }
      />
      <Route
        path="/invoices/:id/print-sender-pickup"
        element={<ProtectedRoute roles={["ADMIN", "EMPLOYEE"]}><InvoiceDocPrint kind="pickup" /></ProtectedRoute>}
      />
      <Route
        path="/invoices/:id/print-receipts-no-price"
        element={<ProtectedRoute roles={["ADMIN", "EMPLOYEE"]}><InvoiceDocPrint kind="noprice" /></ProtectedRoute>}
      />
      <Route
        path="/invoices/:id/receipts"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE"]}>
            <InvoiceReceiptsPrint />
          </ProtectedRoute>
        }
      />
      <Route
        path="/delivery-codes"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE"]}>
            <DeliveryCodes />
          </ProtectedRoute>
        }
      />
      <Route path="/problem-cases" element={<Navigate to="/crm?tab=problems" replace />} />
      <Route path="/petty-cash" element={<ProtectedRoute roles={["ADMIN"]}><PettyCash /></ProtectedRoute>} />
      <Route
        path="/crm"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE"]}>
            <CrmErm />
          </ProtectedRoute>
        }
      />
      <Route path="/shipments" element={<ProtectedRoute roles={["ADMIN","EMPLOYEE","COMPANY"]}><Dashboard/></ProtectedRoute>} />
      <Route path="/pickup-contracts" element={<ProtectedRoute roles={["ADMIN"]}><PickupContracts/></ProtectedRoute>} />
      <Route path="/tasks" element={<ProtectedRoute roles={["ADMIN", "EMPLOYEE", "WAREHOUSE"]}><TeamTasks /></ProtectedRoute>} />
      <Route path="/warehouse-exit/print-labels" element={<ProtectedRoute roles={["ADMIN", "EMPLOYEE", "WAREHOUSE"]}><WarehouseBijakPrint /></ProtectedRoute>} />
      <Route
        path="/warehouse-exit"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE", "WAREHOUSE"]}>
            <WarehouseExit />
          </ProtectedRoute>
        }
      />
      <Route
        path="/notifications"
        element={
          <ProtectedRoute>
            <Notifications />
          </ProtectedRoute>
        }
      />
      <Route
        path="/route-finder"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE"]}>
            <RouteFinder />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sms-panel"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <SmsPanel />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports/affairs"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <ReportAffairs />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports/statement"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <ReportStatement />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports/special"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <ReportSpecial />
          </ProtectedRoute>
        }
      />
      <Route
        path="/finance-entry"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <FinanceEntry />
          </ProtectedRoute>
        }
      />
      <Route
        path="/arrival-status"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE"]}>
            <ArrivalStatus />
          </ProtectedRoute>
        }
      />
      <Route
        path="/warehouse-stock"
        element={
          <ProtectedRoute roles={["ADMIN", "EMPLOYEE"]}>
            <WarehouseStock />
          </ProtectedRoute>
        }
      />
      <Route
        path="/finance-invoice"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <FinanceInvoiceCosts />
          </ProtectedRoute>
        }
      />
      <Route
        path="/finance-report"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <FinanceReport />
          </ProtectedRoute>
        }
      />
      <Route
        path="/call-reports"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <BaseData fixedTable="callReports" />
          </ProtectedRoute>
        }
      />
      {Object.entries({"/finance/cities":"city","/profit":"company","/rewards":"staff","/postpaid":"post"}).map(([path,view])=><Route key={path} path={path} element={<ProtectedRoute roles={["ADMIN"]}><Accounts key={path} view={view}/></ProtectedRoute>}/>)}
      <Route path="/finance/ambassadors" element={<ProtectedRoute roles={["ADMIN"]}><AmbassadorFund /></ProtectedRoute>} />
      <Route path="/finance/receivers" element={<ProtectedRoute roles={["ADMIN"]}><ReceiverFund /></ProtectedRoute>} />
      <Route
        path="/finance/:kind?"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <FinanceLedger />
          </ProtectedRoute>
        }
      />
      <Route path="/settings/maintenance" element={<ProtectedRoute roles={["ADMIN"]}><Maintenance/></ProtectedRoute>} />
      <Route
        path="/base-data/:table?"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <BaseData />
          </ProtectedRoute>
        }
      />
      <Route
        path="/pakshoma-load-print"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <PakshomaLoadPrint />
          </ProtectedRoute>
        }
      />
      <Route
        path="/pakshoma-test"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <PakshomaTest />
          </ProtectedRoute>
        }
      />
      <Route
        path="/tickets"
        element={
          <ProtectedRoute>
            <Tickets />
          </ProtectedRoute>
        }
      />
      <Route
        path="/tickets/:id"
        element={
          <ProtectedRoute>
            <TicketDetail />
          </ProtectedRoute>
        }
      />
      <Route
        path="/fund"
        element={
          <ProtectedRoute roles={["ADMIN", "COMPANY"]}>
            <FinancialFund />
          </ProtectedRoute>
        }
      />
      <Route
        path="/partners"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <PartnersAdmin />
          </ProtectedRoute>
        }
      />
      <Route
        path="/employees"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <EmployeesAdmin />
          </ProtectedRoute>
        }
      />
      <Route
        path="/leads"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <LeadsAdmin />
          </ProtectedRoute>
        }
      />
      <Route
        path="/warehouses"
        element={
          <ProtectedRoute roles={["ADMIN"]}>
            <WarehousesAdmin />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
