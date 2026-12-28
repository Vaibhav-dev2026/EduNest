import AppRoutes from "./routes/AppRoutes";
import HelpAssistant from "./components/common/HelpAssistant";

import "./styles/main.css";
import "./styles/variables.css";
import "./styles/dashboard.css";
import "./styles/forms.css";
import "./styles/tables.css";
import "./styles/responsive.css";

function App() {

    return (

        <>
            <AppRoutes />
            <HelpAssistant />
        </>

    );

}

export default App;