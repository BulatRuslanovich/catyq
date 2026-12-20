package ru.catyq.app

import android.content.Intent
import android.hardware.biometrics.BiometricManager.Authenticators.*
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.*
import android.view.WindowManager
import androidx.activity.*
import androidx.activity.compose.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*

class MainActivity : ComponentActivity() {
    private val vm by viewModels<Model>()
    private var unlocked by mutableStateOf(false)
    private var asking = false
    private val networkPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            vm.network.result(granted)
        }

    private var pdfMonth: String? = null
    private val pdfDestination =
        registerForActivityResult(ActivityResultContracts.CreateDocument("application/pdf")) { uri
            ->
            val month = pdfMonth
            pdfMonth = null
            if (uri != null && month != null)
                lifecycleScope.launch {
                    snapshotFlow { unlocked }.first { it }
                    vm.busy.first { !it }
                    if (vm.state.value?.dashboard != null) vm.export(uri, "pdf", month)
                }
        }

    fun saveReport(month: String) {
        pdfMonth = month
        pdfDestination.launch("catyq-$month.pdf")
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("pdfMonth", pdfMonth)
        super.onSaveInstanceState(outState)
    }

    private fun receive(i: Intent) {
        vm.autoFile = i.action == Intent.ACTION_SEND
        if (vm.autoFile)
            vm.file.value =
                i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)?.takeIf {
                    it.scheme == "content"
                }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        receive(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pdfMonth = savedInstanceState?.getString("pdfMonth")
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        if (savedInstanceState == null) receive(intent)
        if (Build.VERSION.SDK_INT >= 37) {
            lifecycleScope.launch {
                repeatOnLifecycle(Lifecycle.State.STARTED) {
                    for (request in vm.network.requests) networkPermission.launch(
                        android.Manifest.permission.ACCESS_LOCAL_NETWORK
                    )
                }
            }
        }
        setContent {
            if (unlocked) Catyq(vm)
            else
                Button(onClick = { unlock() }, modifier = Modifier.systemBarsPadding()) {
                    Text("Разблокировать")
                }
        }
    }

    override fun onStop() {
        super.onStop()
        unlocked = false
    }

    override fun onStart() {
        super.onStart()
        unlock()
    }

    private fun unlock() {
        if (asking) return
        lifecycleScope.launch {
            val lock = appSettings()
            if (!lock) {
                vm.resume(foreground = true)
                unlocked = true
                return@launch
            }
            asking = true
            BiometricPrompt.Builder(this@MainActivity)
                .setTitle("Открыть Catyq")
                .setAllowedAuthenticators(BIOMETRIC_STRONG or DEVICE_CREDENTIAL)
                .build()
                .authenticate(
                    CancellationSignal(),
                    mainExecutor,
                    object : BiometricPrompt.AuthenticationCallback() {
                        override fun onAuthenticationSucceeded(
                            result: BiometricPrompt.AuthenticationResult
                        ) {
                            asking = false
                            vm.resume(foreground = true)
                            unlocked = true
                        }

                        override fun onAuthenticationError(code: Int, message: CharSequence) {
                            asking = false
                        }
                    },
                )
        }
    }

    private suspend fun appSettings() =
        vm.app.settings.data.first()[booleanPreferencesKey("lock")] == true
}
