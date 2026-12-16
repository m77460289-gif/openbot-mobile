import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

val stableDebugKeystorePath = providers.environmentVariable("OPENBOT_DEBUG_KEYSTORE_PATH").orNull
val stableDebugStorePassword = providers.environmentVariable("OPENBOT_DEBUG_STORE_PASSWORD").orNull
val stableDebugKeyPassword = providers.environmentVariable("OPENBOT_DEBUG_KEY_PASSWORD").orNull
val stableDebugKeyAlias = providers.environmentVariable("OPENBOT_DEBUG_KEY_ALIAS").orNull
val hasStableDebugSigning = listOf(
    stableDebugKeystorePath,
    stableDebugStorePassword,
    stableDebugKeyPassword,
    stableDebugKeyAlias
).all { !it.isNullOrBlank() }

android {
    namespace = "run.openbot.mobile"
    compileSdk {
        version = release(37) {
            minorApiLevel = 1
        }
    }
    defaultConfig {
        applicationId = "run.openbot.mobile"
        minSdk = 29
        targetSdk = 36
        versionCode = 10
        versionName = "0.2.8"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    signingConfigs {
        if (hasStableDebugSigning) {
            create("stableDebug") {
                storeFile = file(requireNotNull(stableDebugKeystorePath))
                storeType = "PKCS12"
                storePassword = requireNotNull(stableDebugStorePassword)
                keyAlias = requireNotNull(stableDebugKeyAlias)
                keyPassword = requireNotNull(stableDebugKeyPassword)
            }
        }
    }
    buildTypes {
        getByName("debug") {
            if (hasStableDebugSigning) {
                signingConfig = signingConfigs.getByName("stableDebug")
            }
        }
    }
    buildFeatures { compose = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions { unitTests.isReturnDefaultValues = true }
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2026.12.00")
    implementation(composeBom)
    androidTestImplementation(composeBom)
    implementation("androidx.annotation:annotation:1.9.0")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.appcompat:appcompat:1.8.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.lifecycle:lifecycle-viewmodel-ktx:2.11.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.11.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.0")
    debugImplementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    testImplementation("junit:junit:4.13.2")
}
